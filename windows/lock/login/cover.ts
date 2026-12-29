// Covers every screen with the login screen, as a lock screen: Hyprland shows nothing else until it is unlocked.
import { Gdk } from "ags/gtk4"
import GLib from "gi://GLib"
import Gtk4SessionLock from "gi://Gtk4SessionLock"
import { createRoot } from "gnim"
import { LoginWindow } from "./LoginWindow"
import { disposers, Door, entries, session, setMessage } from "./state"

/** `gone` also runs when it didn't work. */
export function cover(door: Door, covered: () => void, gone: () => void) {
    const inst = Gtk4SessionLock.Instance.new()
    session.current = inst

    const cleanup = () => {
        for (const d of disposers.splice(0)) d()
        entries.length = 0
        setMessage("")
        session.current = null
        gone()
    }
    inst.connect("monitor", (_, monitor: Gdk.Monitor) => {
        const win = createRoot((dispose) => {
            let disposed = false
            const once = () => {
                if (disposed) return
                disposed = true
                dispose()
            }
            disposers.push(once)
            const win = LoginWindow({ door })
            win.connect("destroy", once)
            return win
        })
        inst.assign_window_to_monitor(win, monitor)
        win.present()
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            entries[0]?.grab_focus()
            return GLib.SOURCE_REMOVE
        })
    })
    inst.connect("locked", covered)
    inst.connect("unlocked", cleanup)
    inst.connect("failed", () => {
        console.error("failed to acquire the session lock")
        cleanup()
    })
    inst.lock()
}
