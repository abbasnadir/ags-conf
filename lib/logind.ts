// "Inhibitors" of systemd-logind or elogind: they last until the returned number is given back, or the
// shell ends.
import Gio from "gi://Gio"
import GLib from "gi://GLib"

export const LOGIND = ["org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager"] as const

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
