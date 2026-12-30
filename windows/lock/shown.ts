// Where the shell draws something on the lock screen.
import { Gdk } from "ags/gtk4"
import { createComputed } from "gnim"
import { hstate } from "../../shared/lib/hyprland"
import { locked } from "../../shared/services/windows"
import { settings } from "../../shared/settings/options"
import { ownLook } from "./run"

/** Whether the screen is locked and `monitor` is one with the clock and the password */
export const hasLockParts = (monitor: Gdk.Monitor) =>
    createComputed(() => {
        const chosen = settings.lock.screen()
        const here = !hstate().monitors.some((m) => m.name === chosen) || monitor.get_connector() === chosen
        return locked() && !ownLook() && here
    })
