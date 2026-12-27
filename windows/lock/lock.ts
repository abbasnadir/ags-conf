// Locking and unlocking.
import GLib from "gi://GLib"
import Gtk4SessionLock from "gi://Gtk4SessionLock"
import { exists, writeText } from "../../shared/lib/util"
import { notify } from "../../shared/services/desktop/notifications"
import { closeAllPopups } from "../../shared/services/popups"
import { setLocked } from "../../shared/services/windows"
import { cover } from "./cover"
import { pamDoor, pamService } from "./password"
import { closePreview } from "./preview"
import { session } from "./state"

// Marks that the screen is locked, so a restart after a crash locks it again.
const LOCK_FLAG = `${GLib.get_user_runtime_dir()}/ags-shell.locked`

export function restoreLock() {
    if (exists(LOCK_FLAG)) lockScreen()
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
    closePreview()
    closeAllPopups()
    cover(
        pamDoor,
        () => {
            setLocked(true)
            writeText(LOCK_FLAG, "")
        },
        () => {
            GLib.unlink(LOCK_FLAG)
            setLocked(false)
        },
    )
}
