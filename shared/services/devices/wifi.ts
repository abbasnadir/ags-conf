// Joining Wi-Fi networks and saving their passwords. Everything about saved ones is in connections.ts.
import NM from "gi://NM"
import GLib from "gi://GLib"
import { checkServer, commit, connectSaved, Failure, nmcli, setPassword, wrongFormat, wrongServer } from "./connections"
import { AccessPoint, client, keyOf, networkKey } from "./network"

// Bits of NM80211ApSecurityFlags
const PSK = 0x100
const ENTERPRISE = 0x200 | 0x2000
const SAE = 0x400
const OWE = 0x800 | 0x1000

/** Encrypted networks can also be open to everyone ("Enhanced Open"). */
export const needsPassword = (ap: AccessPoint) =>
    ap.secured && (!(ap.security & OWE) || !!(ap.security & (PSK | SAE | ENTERPRISE)))

/** Networks of schools and companies, where everyone has an own user name. */
export const needsUser = (ap: AccessPoint) => !!(ap.security & ENTERPRISE) && !(ap.security & (PSK | SAE))

/** Ways to send the password. Both ask for a user name; PEAP is by far the most common. */
export type LoginMethod = "peap" | "ttls"
export interface Login {
    password: string
    user?: string
    method?: LoginMethod
    /** Name of the server that checks the login. Only with it the PC notices a fake network. */
    server?: string
}

/**
 * Saved networks by name and whether they are secured, so that an open network can't pass for a saved
 * one. Don't use ap.get_connections() here: its introspection data makes gjs free connections libnm still
 * owns, which crashes the shell after a few scans.
 */
export function savedNetworks() {
    const saved = new Map<string, NM.RemoteConnection>()
    const used = (c?: NM.RemoteConnection) => Number(c?.get_setting_connection()?.timestamp ?? -1)
    for (const c of client?.get_connections() ?? []) {
        const ssid = c.get_setting_wireless()?.get_ssid()
        const text = ssid && NM.utils_ssid_to_utf8(ssid.toArray())
        if (!text) continue
        const key = networkKey(text, c.get_setting_wireless_security() !== null)
        // Other programs may have saved it twice.
        if (used(c) > used(saved.get(key))) saved.set(key, c)
    }
    return saved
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

function enterpriseLogin({ user = "", password, method = "peap", server = "" }: Login) {
    const s = new NM.Setting8021x({ identity: user, password, passwordFlags: NM.SettingSecretFlags.NONE })
    s.add_eap_method(method)
    if (method === "peap") s.phase2Auth = "mschapv2"
    else s.phase2Auth = "pap"
    checkServer(s, server)
    return s
}

/** Saves a network with its password. It goes over D-Bus, because everyone can read the arguments of a command. */
async function saveNetwork(ssid: string, login: Login, keyMgmt: string, hidden = false) {
    const connection = NM.SimpleConnection.new()
    const general = new NM.SettingConnection({ id: ssid, uuid: NM.utils_uuid_generate(), type: "802-11-wireless" })
    connection.add_setting(general)
    connection.add_setting(new NM.SettingWireless({ ssid: new GLib.Bytes(new TextEncoder().encode(ssid)), hidden }))
    const s = new NM.SettingWirelessSecurity({ keyMgmt })
    if (keyMgmt === "wpa-eap") connection.add_setting(enterpriseLogin(login))
    else setPassword(s, login.password)
    connection.add_setting(s)
    try {
        return await addConnection(connection)
    } catch {
        // Some systems let normal users only add networks of their own.
        general.add_permission("user", GLib.get_user_name(), null)
        return addConnection(connection)
    }
}

async function changeLogin(connection: NM.RemoteConnection, login: Login, keyMgmt: string) {
    if (keyMgmt === "wpa-eap") {
        // Replaces the old one, which may have another method.
        connection.add_setting(enterpriseLogin(login))
    } else {
        setPassword(connection.get_setting_wireless_security()!, login.password)
    }
    await commit(connection)
}

async function connectWithLogin(ssid: string, login: Login, keyMgmt: string, hidden: boolean): Promise<Failure | null> {
    const wrong = keyMgmt === "wpa-eap" ? (login.user ? wrongServer(login.server) : "Enter your user name too") : wrongFormat(login.password, keyMgmt)
    if (wrong) return { message: wrong, login: true }
    try {
        const saved = savedNetworks().get(networkKey(ssid, true))
        if (saved) await changeLogin(saved, login, keyMgmt)
        const connection = saved ?? (await saveNetwork(ssid, login, keyMgmt, hidden))
        const failed = await connectSaved(connection.get_uuid()!)
        // A mistyped password isn't worth keeping. After any other problem it may well be right.
        if (failed?.login && !saved) connection.delete_async(null, null)
        return failed?.login && login.server ? { ...failed, message: "Could not connect. Check your login and the server, then try again." } : failed
    } catch (e) {
        console.error("could not save the network:", e)
        return { message: "NetworkManager didn't accept this network", login: false }
    }
}

/** Connects and resolves to what went wrong, or null. Saved networks don't need the password again. */
export async function connectTo(ap: AccessPoint, login?: Login): Promise<Failure | null> {
    const { ssid } = ap
    if (login) {
        const keyMgmt = needsUser(ap) ? "wpa-eap" : ap.security & PSK ? "wpa-psk" : ap.security & SAE ? "sae" : "none"
        return connectWithLogin(ssid, login, keyMgmt, false)
    }
    const saved = savedNetworks().get(keyOf(ap))
    if (saved) return connectSaved(saved.get_uuid()!)
    return nmcli("device", "wifi", "connect", ssid)
}

export const connectHidden = (ssid: string, password: string) =>
    password
        ? connectWithLogin(ssid, { password }, "wpa-psk", true)
        : nmcli("device", "wifi", "connect", ssid, "hidden", "yes")

/** Whether the click on a network has to ask for the password first */
export const asksPassword = (ap: AccessPoint) => needsPassword(ap) && !savedNetworks().has(networkKey(ap.ssid, true))
