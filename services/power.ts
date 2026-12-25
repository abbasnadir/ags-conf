// Sleep, the power menu and what the power button, the sleep key and the lid do.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { dispatch, evalLua, hstate, hypr, json, luaStr } from "../lib/hypr"
import { openPopup } from "../lib/popup"
import { ButtonAction, SleepKind, settings } from "../lib/settings"
import { runTool } from "../lib/tools"
import { SAFE_MODE } from "../lib/util"
import { lock, locked } from "../widget/lock/Lock"
import { powerAction } from "./system"

const LOGIND = ["org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager"] as const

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

// ----------------------------------------------------------------------------- what this PC can do
const [sleepKinds, setSleepKinds] = createState<SleepKind[]>(["suspend"])
const [lidSwitch, setLidSwitch] = createState("")
export { sleepKinds, lidSwitch }

const METHODS: Record<SleepKind, string> = {
    "suspend": "CanSuspend",
    "suspend-then-hibernate": "CanSuspendThenHibernate",
    "hybrid-sleep": "CanHybridSleep",
    "hibernate": "CanHibernate",
}

function askLogind(method: string): Promise<string> {
    return new Promise((resolve) =>
        Gio.DBus.system.call(...LOGIND, method, null, null, Gio.DBusCallFlags.NONE, -1, null, (bus, res) => {
            try {
                resolve((bus!.call_finish(res).deepUnpack() as [string])[0])
            } catch {
                resolve("na")
            }
        }),
    )
}

// ----------------------------------------------------------------------------- buttons and lid
let inhibitFd = -1

/** Keeps systemd from reacting to these keys itself, for as long as the shell runs. */
function inhibit(what: string[]) {
    if (inhibitFd >= 0) GLib.close(inhibitFd)
    inhibitFd = -1
    if (!what.length) return true
    try {
        const [, fds] = Gio.DBus.system.call_with_unix_fd_list_sync(
            ...LOGIND,
            "Inhibit",
            new GLib.Variant("(ssss)", [what.join(":"), "ags-shell", "Set on the Power page", "block"]),
            new GLib.VariantType("(h)"),
            Gio.DBusCallFlags.NONE,
            -1,
            null,
            null,
        )
        if (fds) inhibitFd = fds.steal_fds()[0]
        return true
    } catch (e) {
        console.error("systemd keeps handling the power buttons:", e)
        return false
    }
}

function syncButtons() {
    const { powerButton, sleepButton, lid } = settings.power
    const binds: string[] = []
    const what: string[] = []
    const add = (option: () => ButtonAction, handles: string, keys: string[], request: string) => {
        if (option() === "system") return
        what.push(handles)
        for (const k of keys) binds.push(`hl.bind(${luaStr(k)}, hl.dsp.exec_cmd(${luaStr(`ags request button ${request}`)}), { locked = true })`)
    }
    add(powerButton.peek, "handle-power-key", ["XF86PowerOff"], "power")
    add(sleepButton.peek, "handle-suspend-key", ["XF86Sleep"], "sleep")
    const name = lidSwitch.peek()
    if (name) {
        add(lid.peek, "handle-lid-switch", [`switch:on:${name}`], "lid")
        if (lid.peek() !== "system") {
            binds.push(`hl.bind(${luaStr(`switch:off:${name}`)}, hl.dsp.dpms({ action = "on" }), { locked = true })`)
        }
    }
    if (!inhibit(what)) binds.length = 0
    evalLua(
        `for _, b in ipairs(ags_power_binds or {}) do pcall(function() b:unbind() end) end ` +
            `ags_power_binds = { ${binds.join(", ")} }`,
    )
}

/** A button was pressed or the lid was closed. */
export function pressed(button: string) {
    const { powerButton, sleepButton, lid } = settings.power
    // With another screen the laptop is probably meant to be used closed.
    if (button === "lid" && hstate.peek().monitors.length > 1) return
    const action = (button === "lid" ? lid : button === "sleep" ? sleepButton : powerButton).peek()
    if (action !== "system" && action !== "none") runPower(action)
}

export async function initPower() {
    const { powerButton, sleepButton, lid } = settings.power
    for (const o of [powerButton, sleepButton, lid]) o.get.subscribe(syncButtons)

    const devices = await json<{ switches?: { name: string }[] }>("devices")
    setLidSwitch(devices?.switches?.find((s) => /lid/i.test(s.name))?.name ?? "")
    if (!SAFE_MODE || [powerButton, sleepButton, lid].some((o) => o.peek() !== "system")) syncButtons()
    // Hyprland forgets the shortcuts when its config is reloaded.
    hypr.connect("config-reloaded", syncButtons)

    const kinds = Object.keys(METHODS) as SleepKind[]
    const answers = await Promise.all(kinds.map((k) => askLogind(METHODS[k])))
    setSleepKinds(kinds.filter((_, i) => answers[i] === "yes" || answers[i] === "challenge"))
}
