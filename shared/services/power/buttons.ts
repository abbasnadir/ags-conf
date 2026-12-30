// What the power button, the sleep key and the lid do.
import Gio from "gi://Gio"
import { createState } from "gnim"
import { evalLua, hstate, hypr, json, luaStr } from "../../lib/hyprland"
import { inhibit, LOGIND, release } from "../../lib/logind"
import { SAFE_MODE } from "../../lib/util"
import { settings } from "../../settings/options"
import { ButtonAction, SleepKind } from "../../settings/types"
import { notify } from "../desktop/notifications"
import { onPowerRefused, runPower } from "./actions"

const [sleepKinds, setSleepKinds] = createState<SleepKind[]>(["suspend"])
export { sleepKinds }
const [lidSwitch, setLidSwitch] = createState("")
export { lidSwitch }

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
function takeOver(what: string[]) {
    release(inhibitFd)
    inhibitFd = what.length ? inhibit(what.join(":"), "Set on the Power page", "block") : -1
    return !what.length || inhibitFd >= 0
}

function syncButtons() {
    const { powerButton, sleepButton, lid } = settings.power
    const binds: string[] = []
    const what: string[] = []
    const add = (option: () => ButtonAction, handles: string, keys: string[], request: string) => {
        if (option() === "system") return
        what.push(handles)
        for (const k of keys) binds.push(`bind(${luaStr(k)}, hl.dsp.exec_cmd(${luaStr(`ags request button ${request}`)}), { locked = true })`)
    }
    add(powerButton.peek, "handle-power-key", ["XF86PowerOff"], "power")
    add(sleepButton.peek, "handle-suspend-key", ["XF86Sleep"], "sleep")
    const name = lidSwitch.peek()
    if (name) {
        add(lid.peek, "handle-lid-switch", [`switch:on:${name}`], "lid")
        if (lid.peek() !== "system") {
            binds.push(`bind(${luaStr(`switch:off:${name}`)}, hl.dsp.dpms({ action = "on" }), { locked = true })`)
        }
    }
    if (!takeOver(what)) binds.length = 0
    evalLua(
        `for _, b in ipairs(ags_power_binds or {}) do pcall(function() b:unbind() end) end ` +
            `local bind = ags_keys and ags_keys.bind or hl.bind ` +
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
    onPowerRefused((command) => notify("That didn't work", `Your system didn't allow this: ${command}`))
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
