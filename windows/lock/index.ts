// Lock screen. hyprlock does the locking, and the shell gives it a look and looks after it.
// Also locks before sleep and on `loginctl lock-session`.
import { registerWindow } from "../../shared/services/windows"
import LockBars from "./LockBar"
import { lockScreen } from "./lock"
import { watchLogind } from "./sleep"

export { LockBars }

/** Has to run before anything can ask for the lock screen. */
export function initLock() {
    registerWindow({ lock: () => lockScreen(), previewLock: () => lockScreen({ preview: true }) })
    watchLogind()
}
