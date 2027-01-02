// Power: actions, buttons, staying awake, idle times, night light, and the gaming and battery modes.
import GLib from "gi://GLib"
import { evalLua, hstate, json } from "../../shared/lib/hyprland"
import { endSession, inhibit, release } from "../../shared/lib/logind"
import { CACHE_DIR, readText, sh } from "../../shared/lib/util"
import { brightness, setBrightness } from "../../shared/services/devices/brightness"
import { players } from "../../shared/services/desktop/media"
import { powerProfile } from "../../shared/services/devices/power-profile"
import * as actions from "../../shared/services/power/actions"
import * as buttons from "../../shared/services/power/buttons"
import { caffeine, setCaffeineEnabled } from "../../shared/services/power/caffeine"
import { canLock, checkCanLock } from "../../shared/services/power/can-lock"
import { otherRunning } from "../../shared/services/power/idle"
import { nightLight, restartNightLight, setNightLightEnabled } from "../../shared/services/power/night-light"
import { applyPreset, preset } from "../../shared/services/power/presets"
import { popupOpen, closeAllPopups } from "../../shared/services/popups"
import { setCommand } from "../../shared/settings/commands"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { area, called, calls, equal, forgetCalls, has, mayLog, ok, setDevice, signal, sleep, test, until } from "../lib"

const LOGIND = ["org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager"] as const
const wakeUp = () => signal(...LOGIND, "PrepareForSleep", "b", [GLib.Variant.new_boolean(false)])
const option = async (name: string) => await json<{ bool?: boolean; int?: number }>(`getoption ${name}`)
const isOn = async (name: string) => !!((await option(name))?.bool ?? (await option(name))?.int)

area("power", () => {
    test("sleeps, and is done after waking up", async () => {
        forgetCalls()
        const done = actions.powerAction("sleep")
        // Only one at a time
        ok(actions.powerAction("reboot") === done)
        await called("systemctl suspend")
        await signal(...LOGIND, "PrepareForSleep", "b", [GLib.Variant.new_boolean(true)])
        await sleep(200)
        await wakeUp()
        equal(await done, true)
        ok(!calls().some((c) => c.includes("reboot")))
    })

    test("every action of the power menu", async () => {
        settings.forgetCopied.set(true)
        equal(actions.POWER_ACTIONS.map((a) => a.id), ["lock", "sleep", "hibernate", "screen-off", "logout", "reboot", "poweroff", "firmware"])
        ok(actions.runPower("menu") && popupOpen("session").peek())
        closeAllPopups()
        ok(!actions.runPower("nothing"))
        forgetCalls()
        ok(actions.runPower("logout"))
        await called(/hyprshutdown|exit/)
        ok(calls().some((c) => c === "cliphist wipe"), "what was copied isn't forgotten")
        actions.runPower("screen-off")
        await sleep(300)
        equal((await json<{ dpmsStatus: boolean }[]>("monitors"))![0].dpmsStatus, false)
        await actions.setScreen(true)
        equal((await json<{ dpmsStatus: boolean }[]>("monitors"))![0].dpmsStatus, true)
    })

    test("restarts and shuts down, and says when that is refused", async () => {
        mayLog("calls.log; exit 1")
        let refused = ""
        actions.onPowerRefused((command) => (refused = command))
        settings.tools.selected.set({ power: "custom" })
        setCommand("tool:power", { run: "sh -c 'echo {action} >> /tmp/calls.log; exit 1'" })
        forgetCalls()
        equal(await actions.powerAction("poweroff"), false)
        has(refused, "poweroff")
        equal(await actions.powerAction("reboot", "--firmware-setup"), false)
        ok(calls().includes("reboot"))
        for (const [id, action] of [["poweroff", "poweroff"], ["firmware", "reboot"]]) {
            forgetCalls()
            actions.runPower(id)
            await until(() => calls().includes(action))
            await sleep(300)
        }
        setCommand("tool:power", null)
        resetOptions("tools.")
        const done = actions.powerAction("reboot", "--firmware-setup")
        await called("systemctl reboot --firmware-setup")
        equal(await done, true)
    })

    test("knows which ways to sleep this PC has", () => {
        ok(buttons.sleepKinds.peek().includes("suspend"), String(buttons.sleepKinds.peek()))
        equal(buttons.lidSwitch.peek(), "")
    })

    test("the power button, the sleep key and the lid do what was picked", async () => {
        settings.power.powerButton.set("menu")
        await sleep(300)
        const binds = async () => (await json<{ key: string; locked: boolean }[]>("binds"))!.filter((b) => b.key === "XF86PowerOff").length
        equal(await binds(), 1)
        buttons.pressed("power")
        ok(popupOpen("session").peek())
        closeAllPopups()
        settings.power.sleepButton.set("none")
        buttons.pressed("sleep")
        settings.power.lid.set("menu")
        buttons.pressed("lid")
        ok(popupOpen("session").peek())
        closeAllPopups()
        settings.power.powerButton.set("system")
        await sleep(300)
        equal(await binds(), 0)
        buttons.pressed("power")
        ok(!popupOpen("session").peek())
        resetOptions("power.")
    })

    test("a closed lid does nothing while another screen is used", async () => {
        settings.power.lid.set("menu")
        await sh(["hyprctl", "output", "create", "headless", "SECOND"])
        await until(() => hstate.peek().monitors.length === 2)
        buttons.pressed("lid")
        ok(!popupOpen("session").peek())
        await sh(["hyprctl", "output", "remove", "SECOND"])
        await until(() => hstate.peek().monitors.length === 1)
        resetOptions("power.")
        await sleep(500)
    })

    test("holds back sleep, and lets go again", () => {
        const fd = inhibit("idle", "test", "block")
        ok(fd > 0)
        release(fd)
        release(-1)
        setCaffeineEnabled(true)
        setCaffeineEnabled(true)
        equal(caffeine.peek(), true)
        setCaffeineEnabled(false)
        equal(caffeine.peek(), false)
    })

    test("ends the whole login", async () => {
        forgetCalls()
        equal(await endSession(), true)
        await called("logind end c1")
    })

    test("idle times start hypridle with what is set, and not while music plays", async () => {
        for (const p of players.peek()) p.pause()
        await sleep(300)
        forgetCalls()
        settings.idle.enabled.set(true)
        settings.idle.lock.set(5)
        settings.idle.screenOff.set(6)
        settings.idle.sleep.set(0)
        settings.idle.sleepOnBattery.set(7)
        const conf = () => readText(`${CACHE_DIR}/hypridle.conf`) ?? ""
        await called("hypridle -q -c")
        await until(() => conf().includes("timeout = 420"), "the time on battery isn't used")
        has(conf(), /timeout = 300\n  on-timeout = ags request lock/)
        has(conf(), /timeout = 360\n  on-timeout = ags request screen off\n  on-resume = ags request screen on/)
        equal(otherRunning.peek(), false)
        forgetCalls()
        settings.idle.screenOff.set(8)
        await called("hypridle -q -c")
        has(conf(), "timeout = 480")
        setCaffeineEnabled(true)
        await sleep(700)
        forgetCalls()
        setCaffeineEnabled(false)
        await called("hypridle -q -c")
        settings.idle.enabled.set(false)
        await sleep(700)
        resetOptions("idle.")
    })

    test("warm colors in the evening, and their warmth can change", async () => {
        forgetCalls()
        setNightLightEnabled(true)
        await called("hyprsunset")
        await until(() => nightLight.peek())
        forgetCalls()
        settings.nightLight.temperature.set(3000)
        await called("3000")
        setNightLightEnabled(false)
        equal(nightLight.peek(), false)
        restartNightLight()
        equal(nightLight.peek(), false)
        resetOptions("nightLight.")
    })

    test("gaming and battery mode change effects, profile and brightness", async () => {
        setBrightness(0.8)
        applyPreset("gaming")
        await until(() => powerProfile.peek() === "performance")
        await sleep(200)
        equal([await isOn("decoration:blur:enabled"), await isOn("animations:enabled")], [false, false])
        applyPreset("saver")
        await until(() => powerProfile.peek() === "power-saver")
        ok(brightness.peek() <= 0.45)
        equal(settings.presets.active.peek(), "saver")
        // A reload forgets it, and the shell sets it again.
        await evalLua("hl.exec_cmd('hyprctl reload')")
        await sleep(1200)
        equal([await isOn("decoration:blur:enabled"), await isOn("animations:enabled")], [false, true])
        applyPreset("none")
        await until(() => powerProfile.peek() === "balanced")
        await sleep(200)
        equal([brightness.peek(), await isOn("decoration:blur:enabled"), preset.peek()], [0.8, true, "none"])
    })

    test("notices whether the PC can be locked", () => {
        equal(checkCanLock(), true)
        equal(canLock.peek(), true)
    })

    test("the charge of the battery can change", async () => {
        const { batteryPercent, batteryIcon, batteryColor } = await import("../../shared/services/devices/battery")
        const charge = (percent: number, state: number) =>
            setDevice("org.freedesktop.UPower", "/org/freedesktop/UPower/devices/DisplayDevice", "org.freedesktop.UPower.Device", { Percentage: GLib.Variant.new_double(percent), State: GLib.Variant.new_uint32(state) })
        const colors = new Set<string>()
        for (const [percent, state, icon] of [[100, 2, "battery_full"], [50, 2, "battery_3_bar"], [3, 2, "battery_alert"], [30, 1, "battery_charging_full"]] as const) {
            await charge(percent, state)
            await until(() => Math.round(batteryPercent.peek() * 100) === percent && batteryIcon.peek() === icon, `${percent}% has ${batteryIcon.peek()}`)
            colors.add(batteryColor.peek())
        }
        ok(colors.size > 2, [...colors].join())
        await charge(63, 2)
    })
})
