// Lock screen, drawn by the shell. Hyprland keeps everything else hidden through ext-session-lock.
// Also locks before sleep and on `loginctl lock-session`.
import { registerWindow } from "../../shared/services/windows"
import { lockScreen } from "./lock"
import { showPreview } from "./preview"
import { watchLogind } from "./sleep"

/** Has to run before anything can ask for the lock screen. */
export function initLock() {
    registerWindow({ lock: lockScreen, previewLock: showPreview })
    watchLogind()
}
