// Joining Wi-Fi networks and saving their passwords.
import { execAsync } from "ags/process"
import NM from "gi://NM"
import GLib from "gi://GLib"
import { AccessPoint, client, keyOf, networkKey } from "./network"

// Bits of NM80211ApSecurityFlags
const PSK = 0x100
const ENTERPRISE = 0x200 | 0x2000
const SAE = 0x400
const OWE = 0x800 | 0x1000

/** Encrypted networks can also be open to everyone ("Enhanced Open"). */
export const needsPassword = (ap: AccessPoint) =>
    ap.secured && (!(ap.security & OWE) || !!(ap.security & (PSK | SAE | ENTERPRISE)))

/**
 * Saved networks by name and whether they are secured, so that an open network can't pass for a saved
 * one. Don't use ap.get_connections() here: its introspection data makes gjs free connections libnm still
 * owns, which crashes the shell after a few scans.
 */
export function savedNetworks() {
    const saved = new Map<string, NM.RemoteConnection>()
    for (const c of client?.get_connections() ?? []) {
        const ssid = c.get_setting_wireless()?.get_ssid()
        const text = ssid && NM.utils_ssid_to_utf8(ssid.toArray())
        if (text) saved.set(networkKey(text, c.get_setting_wireless_security() !== null), c)
    }
    return saved
}

function setPassword(s: NM.SettingWirelessSecurity, password: string) {
    if (s.keyMgmt === "none") {
        s.set_wep_key(0, password)
    } else {
        s.psk = password
        s.pskFlags = NM.SettingSecretFlags.NONE
    }
}

function addConnection(connection: NM.Connection) {
    return new Promise<NM.RemoteConnection>((resolve, reject) =>
        client!.add_connection_async(connection, true, null, (_, res) => {
            try {
                resolve(client!.add_connection_finish(res))
            } catch (e) {
                reject(e)
            }
        }),
    )
}

/** Saves a network with its password. It goes over D-Bus, because everyone can read the arguments of a command. */
async function saveNetwork(ssid: string, password: string, keyMgmt: string, hidden = false) {
    const connection = NM.SimpleConnection.new()
    const general = new NM.SettingConnection({ id: ssid, uuid: NM.utils_uuid_generate(), type: "802-11-wireless" })
    connection.add_setting(general)
    connection.add_setting(new NM.SettingWireless({ ssid: new GLib.Bytes(new TextEncoder().encode(ssid)), hidden }))
    const s = new NM.SettingWirelessSecurity({ keyMgmt })
    setPassword(s, password)
    connection.add_setting(s)
    try {
        return await addConnection(connection)
    } catch {
        // Some systems let normal users only add networks of their own.
        general.add_permission("user", GLib.get_user_name(), null)
        return addConnection(connection)
    }
}

function changePassword(connection: NM.RemoteConnection, password: string) {
    setPassword(connection.get_setting_wireless_security()!, password)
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

/** Resolves to an error message, or "". */
async function nmcli(args: string[], password: boolean): Promise<string> {
    try {
        await execAsync(["env", "LC_ALL=C.UTF-8", "nmcli", "--wait", "30", ...args])
        return ""
    } catch (e) {
        const text = String(e)
        if (/No such file/.test(text)) return "nmcli is missing, it belongs to NetworkManager"
        if (password && /secrets|password|timeout/i.test(text)) return "Could not connect. Is the password right?"
        return text.match(/Error: (?!Error)(.+)/)?.[1] ?? "Could not connect"
    }
}

function wrongFormat(password: string, keyMgmt: string) {
    if (keyMgmt === "wpa-psk" && !NM.utils_wpa_psk_valid(password)) return "The password has 8 to 63 characters"
    if (keyMgmt === "none" && !NM.utils_wep_key_valid(password, NM.WepKeyType.UNKNOWN)) return "The password doesn't fit this network"
    return ""
}

async function connectWithPassword(ssid: string, password: string, keyMgmt: string, hidden: boolean) {
    const wrong = wrongFormat(password, keyMgmt)
    if (wrong) return wrong
    try {
        const saved = savedNetworks().get(networkKey(ssid, true))
        if (saved) await changePassword(saved, password)
        const connection = saved ?? (await saveNetwork(ssid, password, keyMgmt, hidden))
        const error = await nmcli(["connection", "up", "uuid", connection.get_uuid()!], true)
        // A mistyped password isn't worth keeping.
        if (error && !saved) connection.delete_async(null, null)
        return error
    } catch (e) {
        console.error("could not save the network:", e)
        return "NetworkManager didn't accept this network"
    }
}

/** Connects and resolves to an error message, or "". Saved networks don't need the password again. */
export function connectTo(ap: AccessPoint, password = ""): Promise<string> | string {
    const { ssid } = ap
    if (password) {
        return connectWithPassword(ssid, password, ap.security & PSK ? "wpa-psk" : ap.security & SAE ? "sae" : "none", false)
    }
    const saved = savedNetworks().get(keyOf(ap))
    if (saved) return nmcli(["connection", "up", "uuid", saved.get_uuid()!], needsPassword(ap))
    if (ap.security & ENTERPRISE && !(ap.security & PSK)) {
        return "This network needs a user name. Add it in the advanced network settings below."
    }
    return nmcli(["device", "wifi", "connect", ssid], false)
}

export function connectHidden(ssid: string, password: string) {
    return password
        ? connectWithPassword(ssid, password, "wpa-psk", true)
        : nmcli(["device", "wifi", "connect", ssid, "hidden", "yes"], false)
}

/** Whether the click on a network has to ask for the password first */
export function asksPassword(ap: AccessPoint) {
    const enterprise = ap.security & ENTERPRISE && !(ap.security & PSK)
    return needsPassword(ap) && !enterprise && !savedNetworks().has(networkKey(ap.ssid, true))
}
