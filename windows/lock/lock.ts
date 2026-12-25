// Locking and unlocking.
import { Gdk } from "ags/gtk4"
import GLib from "gi://GLib"
import Gtk4SessionLock from "gi://Gtk4SessionLock"
import { createRoot } from "gnim"
import { exists, writeText } from "../../shared/lib/util"
import { notify } from "../../shared/services/desktop/notifications"
import { closeAllPopups } from "../../shared/services/popups"
import { setLocked } from "../../shared/services/windows"
import { LockWindow } from "./LockWindow"
import { pamService } from "./password"
import { disposers, entries, session, setMessage } from "./state"

// Marks that the screen is locked, so a restart after a crash locks it again.
const LOCK_FLAG = `${GLib.get_user_runtime_dir()}/ags-shell.locked`

export function restoreLock() {
    if (exists(LOCK_FLAG)) lockScreen()
}

function cleanup() {
    GLib.unlink(LOCK_FLAG)
    for (const d of disposers.splice(0)) d()
    entries.length = 0
    setMessage("")
    setLocked(false)
    session.current = null
}

export function lockScreen() {
    if (session.current) return
    if (!Gtk4SessionLock.is_supported()) {
        console.error("ext-session-lock is not supported by the compositor")
        return
    }
    if (!pamService) {
        notify("The screen can't be locked", "No PAM service was found, so no password would be accepted. See docs/troubleshooting.md.")
        return
    }
    closeAllPopups()

    const inst = Gtk4SessionLock.Instance.new()
    session.current = inst

    inst.connect("monitor", (_, monitor: Gdk.Monitor) => {
        const win = createRoot((dispose) => {
            let disposed = false
            const once = () => {
                if (disposed) return
                disposed = true
                dispose()
            }
            disposers.push(once)
            const win = LockWindow()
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
    inst.connect("locked", () => {
        setLocked(true)
        writeText(LOCK_FLAG, "")
    })
    inst.connect("unlocked", cleanup)
    inst.connect("failed", () => {
        console.error("failed to acquire the session lock")
        cleanup()
    })
    inst.lock()
}
