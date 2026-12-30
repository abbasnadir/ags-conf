// Asking logind to hold back sleep, or to leave buttons to the shell.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { readText, SAFE_MODE } from "./util"

export const LOGIND = ["org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager"] as const

/** Id of the session that this process belongs to, "" when it isn't in one */
function sessionOf(pid: number): string {
    try {
        const [path] = Gio.DBus.system.call_sync(...LOGIND, "GetSessionByPID", new GLib.Variant("(u)", [pid]), new GLib.VariantType("(o)"), Gio.DBusCallFlags.NONE, -1, null).deepUnpack() as [string]
        const [id] = Gio.DBus.system
            .call_sync(LOGIND[0], path, "org.freedesktop.DBus.Properties", "Get", new GLib.Variant("(ss)", ["org.freedesktop.login1.Session", "Id"]), new GLib.VariantType("(v)"), Gio.DBusCallFlags.NONE, -1, null)
            .recursiveUnpack() as [string]
        return id
    } catch {
        return ""
    }
}

/** Ends everything of the login that Hyprland runs in, also what it was started from. False when that isn't known. */
export async function endSession(): Promise<boolean> {
    const lock = readText(`${GLib.get_user_runtime_dir()}/hypr/${GLib.getenv("HYPRLAND_INSTANCE_SIGNATURE")}/hyprland.lock`)
    const compositor = Number(lock?.split("\n")[0])
    // As a service, such as with uwsm, it isn't in a session itself.
    const id = (compositor && sessionOf(compositor)) || sessionOf(new Gio.Credentials().get_unix_pid()) || GLib.getenv("XDG_SESSION_ID")
    if (!id) return false
    if (SAFE_MODE) {
        console.log(`safe mode: not ending session ${id}`)
        return true
    }
    return new Promise((resolve) => {
        Gio.DBus.system.call(...LOGIND, "TerminateSession", new GLib.Variant("(s)", [id]), null, Gio.DBusCallFlags.NONE, -1, null, (bus, res) => {
            try {
                bus!.call_finish(res)
                resolve(true)
            } catch (e) {
                console.error("could not end the session:", e)
                resolve(false)
            }
        })
    })
}

/** Returns -1 when it isn't possible. */
export function inhibit(what: string, why: string, mode: "block" | "delay"): number {
    try {
        const [, fds] = Gio.DBus.system.call_with_unix_fd_list_sync(
            ...LOGIND,
            "Inhibit",
            new GLib.Variant("(ssss)", [what, "ags-shell", why, mode]),
            new GLib.VariantType("(h)"),
            Gio.DBusCallFlags.NONE,
            -1,
            null,
            null,
        )
        return fds?.steal_fds()[0] ?? -1
    } catch (e) {
        console.error(`could not inhibit ${what}:`, e)
        return -1
    }
}

export function release(fd: number) {
    try {
        if (fd >= 0) GLib.close(fd)
    } catch {
        /* already closed */
    }
}
