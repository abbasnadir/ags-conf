// Networks that want you to sign in on a web page first, e.g. in hotels and trains. NetworkManager notices
// them, this opens their page.
import { openLink } from "../../lib/tools"
import { settings } from "../../settings/options"
import { notify } from "../desktop/notifications"
import { client, networkState } from "./network"

/** Any page would do, but the network can only answer with its own when the address isn't encrypted. */
const portalPage = () => {
    const uri = client?.connectivityCheckUri ?? ""
    return uri.startsWith("http://") ? uri : "http://neverssl.com"
}

export function openPortal() {
    openLink(portalPage())
    checkInternet()
}

/** Asks NetworkManager to look again, which it does by itself only every few minutes. */
export function checkInternet() {
    client?.check_connectivity_async(null, (_, res) => {
        try {
            client!.check_connectivity_finish(res)
        } catch {
            // checking is switched off in NetworkManager
        }
    })
}

export function initPortal() {
    /** connection whose page was opened already */
    let offered = ""
    let waiting: ReturnType<typeof setTimeout> | null = null
    let checking: ReturnType<typeof setInterval> | null = null

    const offer = () => {
        waiting = null
        const { internet, active } = networkState.peek()
        const connection = client?.get_primary_connection()?.get_uuid() ?? ""
        if (internet !== "portal" || !connection || connection === offered) return
        offered = connection
        const name = active?.ssid ?? "this network"
        if (!settings.openPortal.peek()) return notify("You need to sign in", `You can open the sign-in page of ${name} on the Wi-Fi page.`)
        notify("You need to sign in", `The sign-in page of ${name} opens in your browser.`)
        openPortal()
    }

    const sync = () => {
        const { internet } = networkState.peek()
        const portal = internet === "portal"
        // It can be wrong for a moment while connecting.
        if (portal && waiting === null) waiting = setTimeout(offer, 1500)
        if (portal && checking === null) checking = setInterval(checkInternet, 5000)
        if (!portal && checking !== null) {
            clearInterval(checking)
            checking = null
        }
        // Signed in. The next time the login may have run out.
        if (internet === "yes") offered = ""
    }
    let last = ""
    networkState.subscribe(() => {
        const { internet, connected, wired } = networkState.peek()
        const now = `${internet} ${connected} ${wired}`
        if (now === last) return
        last = now
        sync()
    })
    sync()
}
