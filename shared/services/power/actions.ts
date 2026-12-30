// Lock, sleep, restart and so on: everything the power menu can do.
import Gio from "gi://Gio"
import { dispatch } from "../../lib/hyprland"
import { endSession, LOGIND } from "../../lib/logind"
import { command, runTool } from "../../lib/tools"
import { SAFE_MODE, sh } from "../../lib/util"
import { settings } from "../../settings/options"
import { forgetCopied } from "../desktop/clipboard-history"
import { openPopup } from "../popups"
import { lock, locked } from "../windows"
import { canLock } from "./can-lock"

type PowerAction = "sleep" | "hibernate" | "reboot" | "poweroff"

const wait = (ms: number) => new Promise<void>((resolve) => void setTimeout(resolve, ms))

const onWake = new Set<() => void>()
Gio.DBus.system.signal_subscribe(LOGIND[0], LOGIND[2], "PrepareForSleep", LOGIND[1], null, Gio.DBusSignalFlags.NONE, (_c, _s, _p, _i, _sig, params) => {
    const [starts] = params.deepUnpack() as [boolean]
    if (starts) return
    for (const done of onWake) done()
    onWake.clear()
})

/** The login screen uses this file too, and has no notifications. */
let onRefused = (_command: string) => {}
export const onPowerRefused = (tell: typeof onRefused) => void (onRefused = tell)

async function runPowerAction(action: PowerAction, flags: string): Promise<boolean> {
    let cmd = command("power", { action: action === "sleep" ? settings.power.sleep.peek() : action })
    if (!cmd) return false
    // Nobody sees the question for the administrator password behind the lock screen.
    if (locked.peek()) cmd = cmd.replace(/^(systemctl|loginctl) /, "$1 --no-ask-password ")
    if (SAFE_MODE) {
        console.log(`safe mode: not running "${cmd} ${flags}"`)
        await wait(1500)
        return true
    }
    if (action === "reboot" || action === "poweroff") await forgetCopied()
    const woke = new Promise<void>((resolve) => void onWake.add(resolve))
    const worked = (await sh(["bash", "-c", `(${cmd} ${flags}\n) >&2 && echo worked`])).includes("worked")
    if (!worked) onRefused(cmd)
    // The command is done before the PC sleeps.
    else if (action === "sleep" || action === "hibernate") await Promise.race([woke, wait(20_000)])
    else await wait(10_000)
    return worked
}

let running: Promise<boolean> | null = null

/**
 * Sleep, restart or shut down with the tool picked in Customize. Only one at a time: another request while the PC goes to
 * sleep would wait until it wakes up, and then ask for a password. Resolves to whether it worked, after waking up.
 */
export function powerAction(action: PowerAction, flags = "") {
    running ??= runPowerAction(action, flags).finally(() => (running = null))
    return running
}

/** Resolves to whether it worked. */
export async function logOut(): Promise<boolean> {
    await forgetCopied()
    // The program for it only ends Hyprland. If that was started from a console, whoever is at the locked PC would then
    // be in there, logged in.
    if (locked.peek()) return endSession()
    await runTool("logout")
    return true
}

export const setScreen = (on: boolean) => dispatch(`hl.dsp.dpms({ action = "${on ? "on" : "off"}" })`)

/** Locks first if it can, so the PC wakes up into the lock screen. */
function lockThen(action: "sleep" | "hibernate") {
    if (!canLock.peek() || locked.peek()) return void powerAction(action)
    lock()
    setTimeout(() => powerAction(action), 600)
}

export const POWER_ACTIONS: { id: string; label: string; icon: string; danger?: boolean; run: () => void }[] = [
    { id: "lock", label: "Lock", icon: "lock", run: lock },
    { id: "sleep", label: "Sleep", icon: "bedtime", run: () => lockThen("sleep") },
    { id: "hibernate", label: "Hibernate", icon: "mode_standby", run: () => lockThen("hibernate") },
    { id: "screen-off", label: "Screen off", icon: "desktop_access_disabled", run: () => void setScreen(false) },
    { id: "logout", label: "Log out", icon: "logout", run: () => void logOut() },
    { id: "reboot", label: "Restart", icon: "restart_alt", run: () => void powerAction("reboot"), danger: true },
    { id: "poweroff", label: "Shut down", icon: "power_settings_new", run: () => void powerAction("poweroff"), danger: true },
    { id: "firmware", label: "BIOS", icon: "memory_alt", run: () => void powerAction("reboot", "--firmware-setup"), danger: true },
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
