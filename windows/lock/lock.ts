// Locking and unlocking.
import GLib from "gi://GLib"
import { exists, writeText } from "../../shared/lib/util"
import { notify } from "../../shared/services/desktop/notifications"
import { closeAllPopups } from "../../shared/services/popups"
import { checkCanLock } from "../../shared/services/power/can-lock"
import { setLocked } from "../../shared/services/windows"
import { readClockRoom } from "./config"
import { endPreview, hyprlockActive, hyprlockLocks, LOG, Options, startHyprlock } from "./run"

// Marks that the screen is locked, so a restart after a crash locks it again.
const LOCK_FLAG = `${GLib.get_user_runtime_dir()}/ags-shell.locked`

const events = {
    covered() {
        readClockRoom()
        setLocked(true)
        writeText(LOCK_FLAG, "")
    },
    gone() {
        GLib.unlink(LOCK_FLAG)
        setLocked(false)
    },
    failed() {
        events.gone()
        notify("Your screen is not locked", `hyprlock stopped with an error. You can read it in ${LOG}`)
    },
}

export async function restoreLock() {
    // hyprlock doesn't end with the shell.
    if (exists(LOCK_FLAG) || (await hyprlockLocks())) lockScreen({}, true)
}

export function lockScreen(options: Pick<Options, "fast" | "preview"> = {}, restore = false) {
    if (hyprlockActive()) {
        if (!options.preview) endPreview().then((again) => again && lockScreen(options))
        return
    }
    if (!checkCanLock()) {
        notify("Your screen is not locked", "Install hyprlock with your package manager to lock your screen.")
        return
    }
    closeAllPopups()
    startHyprlock({ ...events, ...options }, restore)
}
