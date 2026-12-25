// Network state from NetworkManager: cable, Wi-Fi and the networks around. Joining them is in wifi.ts, saved
// networks and VPNs are in connections.ts, networks with a sign-in page in portal.ts.
import NM from "gi://NM"
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { createState } from "gnim"
import { debounce, timeout } from "../../lib/util"

export interface AccessPoint {
    ssid: string
    /** 0-100 */
    strength: number
    secured: boolean
    /** Bits of NM80211ApSecurityFlags, WPA and RSN together */
    security: number
}

/** "portal": a web page has to be opened first. "limited": connected, but no internet. */
type Internet = "yes" | "portal" | "limited" | "unknown"

interface NetworkState {
    /** Connected by cable */
    wired: boolean
    /** There is a Wi-Fi adapter */
    wifi: boolean
    enabled: boolean
    connecting: boolean
    connected: boolean
    internet: Internet
    active: AccessPoint | null
    /** The strongest access point of each network, without hidden ones */
    accessPoints: AccessPoint[]
}

const [networkState, setState] = createState<NetworkState>({
    wired: false,
    wifi: false,
    enabled: false,
    connecting: false,
    connected: false,
    internet: "unknown",
    active: null,
    accessPoints: [],
})
export { networkState }
const [scanning, setScanning] = createState(false)
export { scanning }

export const networkKey = (ssid: string, secured: boolean) => `${secured ? "secured" : "open"} ${ssid}`
export const keyOf = (ap: AccessPoint) => networkKey(ap.ssid, ap.secured)

export let client: NM.Client | null = null
let gotClient: (client: NM.Client) => void
/** Never resolves without NetworkManager */
export const clientReady = new Promise<NM.Client>((resolve) => (gotClient = resolve))

function wifiDevice(): NM.DeviceWifi | null {
    const all = (client?.get_devices() ?? []).filter((d): d is NM.DeviceWifi => d instanceof NM.DeviceWifi)
    return all.find((d) => d.get_state() === NM.DeviceState.ACTIVATED) ?? all[0] ?? null
}

function read(ap: NM.AccessPoint): AccessPoint | null {
    const bytes = ap.get_ssid()?.toArray()
    const ssid = bytes && NM.utils_ssid_to_utf8(bytes)
    if (!ssid) return null
    const security = ap.get_wpa_flags() | ap.get_rsn_flags()
    return { ssid, strength: ap.get_strength(), secured: security !== 0 || (ap.get_flags() & 1) !== 0, security }
}

let watched: [NM.AccessPoint, number] | null = null

function watchStrength(ap: NM.AccessPoint | null) {
    if (ap === (watched?.[0] ?? null)) return
    if (watched) watched[0].disconnect(watched[1])
    watched = ap && [ap, ap.connect("notify::strength", update)]
}

function internet(): Internet {
    switch (client?.connectivity) {
        case NM.ConnectivityState.FULL:
            return "yes"
        case NM.ConnectivityState.PORTAL:
            return "portal"
        case NM.ConnectivityState.LIMITED:
            return "limited"
        default:
            return "unknown"
    }
}

const update = debounce(100, () => {
    if (!client) return
    const wifi = wifiDevice()
    const deviceState = wifi?.get_state() ?? NM.DeviceState.UNKNOWN
    const connected = deviceState === NM.DeviceState.ACTIVATED
    const current = wifi?.get_active_access_point() ?? null
    watchStrength(current)

    const strongest = new Map<string, AccessPoint>()
    for (const item of wifi?.get_access_points() ?? []) {
        const ap = read(item)
        if (ap && ap.strength > (strongest.get(keyOf(ap))?.strength ?? -1)) strongest.set(keyOf(ap), ap)
    }
    const main = client.get_primary_connection()?.get_connection_type()
    const cable = client
        .get_devices()
        .some((d) => d instanceof NM.DeviceEthernet && d.get_state() === NM.DeviceState.ACTIVATED)
    setState({
        wired: main === "802-3-ethernet" || (main !== "802-11-wireless" && !connected && cable),
        wifi: wifi !== null,
        enabled: client.wirelessEnabled,
        connecting: deviceState >= NM.DeviceState.PREPARE && deviceState < NM.DeviceState.ACTIVATED,
        connected,
        internet: internet(),
        active: current && read(current),
        accessPoints: [...strongest.values()],
    })
})

function watchDevice(device: NM.Device) {
    if (device instanceof NM.DeviceEthernet) device.connect("state-changed", update)
    if (!(device instanceof NM.DeviceWifi)) return
    device.connect("state-changed", update)
    device.connect("access-point-added", update)
    device.connect("access-point-removed", update)
    device.connect("notify::active-access-point", update)
    device.connect("notify::last-scan", () => {
        setScanning(false)
        update()
    })
}

NM.Client.new_async(null, (_, res) => {
    try {
        client = NM.Client.new_finish(res)
    } catch (e) {
        console.error("NetworkManager can't be reached:", e)
        return
    }
    for (const device of client.get_devices()) watchDevice(device)
    client.connect("device-added", (_c, device) => {
        watchDevice(device as NM.Device)
        update()
    })
    for (const signal of ["device-removed", "notify::primary-connection", "notify::wireless-enabled", "notify::nm-running", "notify::connectivity"] as const) {
        client.connect(signal, update)
    }
    update()
    gotClient(client)
})

export function setWifiEnabled(on: boolean) {
    client?.dbus_set_property(
        "/org/freedesktop/NetworkManager",
        "org.freedesktop.NetworkManager",
        "WirelessEnabled",
        GLib.Variant.new_boolean(on),
        -1,
        null,
        (_, res) => {
            try {
                client!.dbus_set_property_finish(res)
            } catch (e) {
                console.error("could not switch Wi-Fi:", e)
                update()
            }
        },
    )
}

export function scan() {
    const device = wifiDevice()
    if (!device || scanning.peek()) return
    setScanning(true)
    timeout(15_000, () => setScanning(false))
    device.request_scan_async(null, (_, res: Gio.AsyncResult) => {
        try {
            device.request_scan_finish(res)
        } catch {
            // NetworkManager refuses a scan right after another one.
            setScanning(false)
        }
    })
}

export function disconnectWifi() {
    const device = wifiDevice()
    device?.disconnect_async(null, (_, res) => {
        try {
            device.disconnect_finish(res)
        } catch (e) {
            console.error("could not disconnect:", e)
        }
    })
}

export function strengthIcon(s: number) {
    if (s > 75) return "signal_wifi_4_bar"
    if (s > 50) return "network_wifi_3_bar"
    if (s > 25) return "network_wifi_2_bar"
    return "network_wifi_1_bar"
}

export const networkIcon = networkState((n) => {
    if (n.wired) return "lan"
    if (!n.wifi || !n.enabled) return "wifi_off"
    if (n.connecting) return "wifi_find"
    if (!n.connected) return "signal_wifi_statusbar_not_connected"
    if (n.internet === "portal") return "captive_portal"
    if (n.internet === "limited") return "signal_wifi_bad"
    return strengthIcon(n.active?.strength ?? 0)
})

export const networkLabel = networkState((n) => {
    if (n.internet === "portal" && (n.wired || n.connected)) return "Sign in needed"
    if (n.internet === "limited" && (n.wired || n.connected)) return "No internet"
    if (n.wired) return "Ethernet"
    if (!n.wifi || !n.enabled) return "Off"
    return n.connected && n.active ? n.active.ssid : "Not connected"
})
