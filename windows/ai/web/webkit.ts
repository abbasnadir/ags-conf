// Loads WebKit, which is optional, only when the Web tab is used.
import { execAsync } from "ags/process"
import { which } from "../../../shared/lib/util"

export type WebKitNS = typeof import("gi://WebKit?version=6.0").default
export type WebView = InstanceType<WebKitNS["WebView"]>

// ---------------------------------------------------------------- web view

let WebKit: WebKitNS | null | undefined

export async function loadWebKit() {
    if (WebKit !== undefined) return WebKit
    try {
        WebKit = (await import("gi://WebKit?version=6.0")).default
    } catch (e) {
        console.error("ai web: WebKit is missing. Install webkitgtk-6.0", e)
        WebKit = null
    }
    return WebKit
}

/** WebKit runs pages in a sandbox and ends the whole shell when the system doesn't allow one. */
export async function canSandbox() {
    if (!which("bwrap")) return true
    try {
        await execAsync(["bwrap", "--unshare-user", "--ro-bind", "/", "/", "true"])
        return true
    } catch (e) {
        console.error("ai web: no sandbox:", e)
        return false
    }
}
