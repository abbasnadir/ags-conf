// Saved connections of NetworkManager: Wi-Fi networks, cable and VPNs, and their settings.
import { execAsync } from "ags/process"
import NM from "gi://NM"
import { createState } from "gnim"
import { debounce } from "../../lib/util"
import { client, clientReady } from "./network"

export type ConnectionKind = "wifi" | "cable" | "vpn"

export interface SavedConnection {
    uuid: string
    name: string
    kind: ConnectionKind
    state: "on" | "connecting" | "off"
    /** connects by itself */
    auto: boolean
    login: "none" | "password" | "user"
    /** address set by hand, with the size of the network, e.g. 192.168.1.20/24. "" = automatic */
    address: string
    gateway: string
    dns: string[]
    /** what it has right now */
    now: { address: string; gateway: string; dns: string[] } | null
    /** when it was last connected, unix seconds */
    used: number
}

const KINDS: Record<string, ConnectionKind> = {
    "802-11-wireless": "wifi",
    "802-3-ethernet": "cable",
    vpn: "vpn",
    wireguard: "vpn",
}

const [connections, setConnections] = createState<SavedConnection[]>([])
export { connections }

export const remote = (uuid: string) => client?.get_connection_by_uuid(uuid) ?? null

const watched = new WeakSet<NM.Object>()

const refresh = debounce(100, () => {
    if (!client) return
    const active = new Map(client.get_active_connections().map((a) => [a.get_uuid(), a]))
    for (const a of active.values()) {
        if (watched.has(a)) continue
        watched.add(a)
        a.connect("notify::state", refresh)
        a.connect("notify::ip4-config", refresh)
    }
    const list = client.get_connections().flatMap((c): SavedConnection[] => {
        const kind = KINDS[c.get_connection_type() ?? ""]
        const uuid = c.get_uuid()
        const general = c.get_setting_connection()
        if (!kind || !uuid || !general) return []
        if (!watched.has(c)) {
            watched.add(c)
            c.connect("changed", refresh)
        }
        const ip = c.get_setting_ip4_config()
        const first = ip && ip.get_num_addresses() > 0 ? ip.get_address(0) : null
        const ip6 = c.get_setting_ip6_config()
        const running = active.get(uuid)
        const config = running?.get_ip4_config()
        const current = config?.get_addresses()[0]
        return [
            {
                uuid,
                name: c.get_id() ?? uuid,
                kind,
                state: !running ? "off" : running.get_state() === NM.ActiveConnectionState.ACTIVATED ? "on" : "connecting",
                auto: general.autoconnect,
                login:
                    c.get_setting_802_1x() || c.get_connection_type() === "vpn"
                        ? "user"
                        : c.get_setting_wireless_security()
                          ? "password"
                          : "none",
                address: first && ip!.get_method() === "manual" ? `${first.get_address()}/${first.get_prefix()}` : "",
                gateway: ip?.get_gateway() ?? "",
                dns: [ip, ip6].flatMap((s) => Array.from({ length: s?.get_num_dns() ?? 0 }, (_, i) => s!.get_dns(i))),
                now: current
                    ? { address: current.get_address(), gateway: config!.get_gateway() ?? "", dns: config!.get_nameservers() }
                    : null,
                used: Number(general.timestamp),
            },
        ]
    })
    setConnections(list.sort((a, b) => b.used - a.used))
})

clientReady.then((c) => {
    for (const signal of ["connection-added", "connection-removed", "active-connection-added", "active-connection-removed"] as const) {
        c.connect(signal, refresh)
    }
    refresh()
})

export type Failure = { message: string; /** the password or user name isn't right */ login: boolean }

/** Runs nmcli. Resolves to null when it worked. Never give it a password: everyone can read the arguments of a command. */
export async function nmcli(...args: string[]): Promise<Failure | null> {
    try {
        // Slow networks need more than half a minute, and stopping earlier would disconnect them again.
        await execAsync(["env", "LC_ALL=C.UTF-8", "nmcli", "--wait", "90", ...args])
        return null
    } catch (e) {
        const text = String(e)
        const fail = (message: string, login = false) => ({ message, login })
        if (/No such file/.test(text)) return fail("Install NetworkManager to connect. The shell can't find nmcli.")
        if (/[Ss]ecrets|802\.1X/.test(text)) return fail("Could not connect. Check your password and try again.", true)
        if (/IP configuration/.test(text)) return fail("This network gave you no address. It may be full, or your signal is too weak.")
        if (/timeout|timed out/i.test(text)) return fail("This network didn't answer. Move closer and try again.")
        if (/could not be found|no suitable device/i.test(text)) return fail("You are out of reach of this network")
        return fail(text.match(/Error: (?!Error)(.+)/)?.[1] ?? "Could not connect")
    }
}

export const connectSaved = (uuid: string) => nmcli("connection", "up", "uuid", uuid)
export const disconnectSaved = (uuid: string) => nmcli("connection", "down", "uuid", uuid)
export const forget = (uuid: string) => nmcli("connection", "delete", "uuid", uuid)
const modify = (uuid: string, ...values: string[]) => nmcli("connection", "modify", "uuid", uuid, ...values)
export const setAuto = (uuid: string, on: boolean) => modify(uuid, "connection.autoconnect", on ? "yes" : "no")

const AF_INET = 2
const AF_INET6 = 10
const isIp = (family: number, text: string) => NM.utils_ipaddr_valid(family, text)

/** Address and gateway "" = automatic, no `dns` = the ones of the network. Resolves to an error message, or "". */
export async function setAddresses(uuid: string, address: string, gateway: string, dns: string[]): Promise<string> {
    if (address) {
        const [ip, size = "24"] = address.split("/")
        if (!isIp(AF_INET, ip) || !/^\d+$/.test(size) || Number(size) > 32) return "An address looks like 192.168.1.20/24"
        if (gateway && !isIp(AF_INET, gateway)) return "A gateway looks like 192.168.1.1"
        address = `${ip}/${size}`
    }
    const wrong = dns.find((d) => !isIp(AF_INET, d) && !isIp(AF_INET6, d))
    if (wrong) return `“${wrong}” isn't the address of a DNS server, those look like 1.1.1.1`
    const own = dns.length ? "yes" : "no"
    const failed = await modify(
        uuid,
        ...(address
            ? ["ipv4.method", "manual", "ipv4.addresses", address, "ipv4.gateway", gateway]
            : ["ipv4.gateway", "", "ipv4.addresses", "", "ipv4.method", "auto"]),
        "ipv4.dns", dns.filter((d) => isIp(AF_INET, d)).join(" "),
        "ipv4.ignore-auto-dns", own,
        "ipv6.dns", dns.filter((d) => isIp(AF_INET6, d)).join(" "),
        "ipv6.ignore-auto-dns", own,
    )
    if (failed) return failed.message
    const active = connections.peek().find((c) => c.uuid === uuid)?.state === "on"
    return (active && (await connectSaved(uuid))?.message) || ""
}

export function commit(connection: NM.RemoteConnection) {
    return new Promise<void>((resolve, reject) =>
        connection.commit_changes_async(true, null, (_, res) => {
            try {
                connection.commit_changes_finish(res)
                resolve()
            } catch (e) {
                reject(e)
            }
        }),
    )
}

/** User name of an enterprise network or VPN */
export function savedUser(uuid: string): string {
    const c = remote(uuid)
    return c?.get_setting_802_1x()?.identity ?? c?.get_setting_vpn()?.get_data_item("username") ?? ""
}

/** The password, which NetworkManager only gives to the user in front of the PC. */
export async function savedPassword(uuid: string): Promise<string> {
    const read = (field: string) =>
        execAsync(["nmcli", "-s", "-e", "no", "-g", field, "connection", "show", "uuid", uuid]).then((s) => s.trim(), () => "")
    const c = remote(uuid)
    if (c?.get_setting_vpn()) return (await read("vpn.secrets")).match(/(?:^|, ?)password ?= ?([^,]*)/)?.[1] ?? ""
    if (c?.get_setting_802_1x()) return read("802-1x.password")
    const key = await read("802-11-wireless-security.psk")
    return key || read("802-11-wireless-security.wep-key0")
}

/** With the name of its server, NetworkManager only gives your login to a server that can prove to have that name. "" = any */
export function checkServer(s: NM.Setting8021x, server: string) {
    if (!server && !s.domainSuffixMatch) return
    s.domainSuffixMatch = server || (null as unknown as string)
    s.systemCaCerts = server !== ""
}

export const wrongServer = (server = "") => (/^([a-z\d-]+(\.[a-z\d-]+)+)?$/i.test(server) ? "" : "A server looks like radius.school.edu")

/** The server of an enterprise network, null when it is checked with a certificate of its own, or not one */
export function savedServer(uuid: string): string | null {
    const s = remote(uuid)?.get_setting_802_1x()
    return s && s.get_ca_cert_scheme() === NM.Setting8021xCKScheme.UNKNOWN ? (s.domainSuffixMatch ?? "") : null
}

/** Changes the login. `server` null = as it was. Resolves to an error message, or "". */
export async function setLogin(uuid: string, user: string, password: string, server: string | null): Promise<string> {
    const c = remote(uuid)
    if (!c) return "This connection is gone"
    const security = c.get_setting_wireless_security()
    const enterprise = c.get_setting_802_1x()
    const vpn = c.get_setting_vpn()
    if (vpn) {
        vpn.add_data_item("username", user)
        vpn.add_data_item("password-flags", "0")
        vpn.add_secret("password", password)
    } else if (enterprise) {
        const wrong = wrongServer(server ?? "")
        if (wrong) return wrong
        if (server !== null) checkServer(enterprise, server)
        enterprise.identity = user
        enterprise.password = password
        enterprise.passwordFlags = NM.SettingSecretFlags.NONE
    } else if (security) {
        const wrong = wrongFormat(password, security.keyMgmt)
        if (wrong) return wrong
        setPassword(security, password)
    }
    try {
        await commit(c)
        return ""
    } catch (e) {
        console.error("could not change the login:", e)
        return "NetworkManager didn't accept the change"
    }
}

export function setPassword(s: NM.SettingWirelessSecurity, password: string) {
    if (s.keyMgmt === "none") {
        s.set_wep_key(0, password)
    } else {
        s.psk = password
        s.pskFlags = NM.SettingSecretFlags.NONE
    }
}

export function wrongFormat(password: string, keyMgmt: string) {
    if (keyMgmt === "wpa-psk" && !NM.utils_wpa_psk_valid(password)) return "The password has 8 to 63 characters"
    if (keyMgmt === "none" && !NM.utils_wep_key_valid(password, NM.WepKeyType.UNKNOWN)) return "The password doesn't fit this network"
    return ""
}

/** Adds a VPN from the file its provider or company gives you. Resolves to an error message, or "". */
export async function importVpn(path: string): Promise<string> {
    const type = path.endsWith(".ovpn") ? "openvpn" : "wireguard"
    const failed = await nmcli("connection", "import", "type", type, "file", path)
    if (failed && type === "openvpn" && /plugin|unknown/i.test(failed.message)) return "Install networkmanager-openvpn first"
    return failed?.message ?? ""
}
