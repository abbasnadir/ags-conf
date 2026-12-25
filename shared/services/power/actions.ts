// Lock, sleep, restart and so on: everything the power menu can do.
import { dispatch } from "../../lib/hyprland"
import { command, runTool } from "../../lib/tools"
import { SAFE_MODE, sh } from "../../lib/util"
import { settings } from "../../settings/options"
import { openPopup } from "../popups"
import { lock, locked } from "../windows"

/** Sleep, restart or shut down with the tool picked in Customize. */
export function powerAction(action: "sleep" | "hibernate" | "reboot" | "poweroff", flags = "") {
    const cmd = command("power", { action: action === "sleep" ? settings.power.sleep.peek() : action })
    if (cmd && !SAFE_MODE) sh(["bash", "-c", `${cmd} ${flags}`])
}

export const setScreen = (on: boolean) => dispatch(`hl.dsp.dpms({ action = "${on ? "on" : "off"}" })`)

/** Locks first, so the PC wakes up into the lock screen. */
function lockThen(action: "sleep" | "hibernate") {
    lock()
    setTimeout(() => powerAction(action), 600)
}

export const POWER_ACTIONS: { id: string; label: string; icon: string; danger?: boolean; run: () => void }[] = [
    { id: "lock", label: "Lock", icon: "lock", run: lock },
    { id: "sleep", label: "Sleep", icon: "bedtime", run: () => lockThen("sleep") },
    { id: "hibernate", label: "Hibernate", icon: "mode_standby", run: () => lockThen("hibernate") },
    { id: "screen-off", label: "Screen off", icon: "desktop_access_disabled", run: () => void setScreen(false) },
    { id: "logout", label: "Log out", icon: "logout", run: () => void runTool("logout") },
    { id: "reboot", label: "Restart", icon: "restart_alt", run: () => powerAction("reboot"), danger: true },
    { id: "poweroff", label: "Shut down", icon: "power_settings_new", run: () => powerAction("poweroff"), danger: true },
    { id: "firmware", label: "BIOS", icon: "memory_alt", run: () => powerAction("reboot", "--firmware-setup"), danger: true },
]

export function runPower(id: string) {
    if (id === "menu") {
        if (!locked.peek()) openPopup("session")
        return true
    }
    const action = POWER_ACTIONS.find((a) => a.id === id)
    action?.run()
    return !!action
}
