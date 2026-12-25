import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { createState } from "gnim"
import { subprocess, Process } from "ags/process"
import { monitorFile } from "ags/file"
import { settings } from "../lib/settings"
import { SAFE_MODE, exists, readText, sh } from "../lib/util"
import { inhibit, release } from "../lib/logind"
import { hypr, setConfig, setRefresh } from "../lib/hypr"
import { whileOpen } from "../lib/popup"
import { command, runTool } from "../lib/tools"
import { hasFanControl, setFan, setPowerProfile } from "./laptop"

// ----------------------------------------------------------------------------- brightness
function listBacklights(): string[] {
    const names: string[] = []
    try {
        const en = Gio.File.new_for_path("/sys/class/backlight").enumerate_children(
            "standard::name",
            Gio.FileQueryInfoFlags.NONE,
            null,
        )
        let info: Gio.FileInfo | null
        while ((info = en.next_file(null)) !== null) names.push(info.get_name())
    } catch {
        /* no backlight, e.g. a desktop PC */
    }
    return names
}

/** The kind the kernel recommends, and of those the one that belongs to a screen in use. */
function bestBacklight(names: string[]) {
    const score = (name: string) => {
        const dir = `/sys/class/backlight/${name}`
        const type = ["raw", "platform", "firmware"].indexOf(readText(`${dir}/type`) ?? "")
        const screen = readText(`${dir}/device/enabled`)
        return type * 10 + (screen === "enabled" ? 1 : screen === "disabled" ? -1 : 0) - (/screenpad|kbd/.test(name) ? 100 : 0)
    }
    return [...names].sort((a, b) => score(b) - score(a))[0]
}

export const backlights = listBacklights()
const device = settings.hardware.backlight.peek()
const backlight = backlights.includes(device) ? device : bestBacklight(backlights)
const BACKLIGHT = backlight ? `/sys/class/backlight/${backlight}` : null
const maxBrightness = Number(readText(`${BACKLIGHT}/max_brightness`) ?? 1) || 1
const readBrightness = () => Number(readText(`${BACKLIGHT}/brightness`) ?? 0) / maxBrightness

const [brightness, setBrightnessState] = createState(BACKLIGHT ? readBrightness() : 0)
export { brightness }
export const hasBacklight = BACKLIGHT !== null

if (BACKLIGHT) {
    monitorFile(`${BACKLIGHT}/brightness`, () => setBrightnessState(readBrightness()))
}

export function setBrightness(value: number) {
    const v = Math.max(0.01, Math.min(1, value))
    setBrightnessState(v)
    if (SAFE_MODE || !BACKLIGHT) return
    runTool("brightness", { percent: Math.round(v * 100), device: backlight })
}

// ----------------------------------------------------------------------------- night light
let sunset: Process | null = null
const [nightLight, setNightLight] = createState(false)
export { nightLight }

/** Leftovers from a previous run of the shell. */
const stopStrayNightLight = () => sh(["bash", "-c", "pkill -x 'hyprsunset|wlsunset|gammastep' || true"])

export function setNightLightEnabled(on: boolean) {
    if (on === nightLight.peek()) return
    if (on) {
        const cmd = command("nightlight", { temp: settings.nightLight.temperature.peek() })
        if (!cmd) return
        stopStrayNightLight().finally(() => {
            sunset = subprocess(
                ["bash", "-c", cmd],
                () => {},
                () => {},
            )
            sunset.connect("exit", () => {
                sunset = null
                setNightLight(false)
            })
            setNightLight(true)
        })
    } else {
        sunset?.kill()
        sunset = null
        stopStrayNightLight()
        setNightLight(false)
    }
}

// ----------------------------------------------------------------------------- caffeine
let inhibitFd = -1
const [caffeine, setCaffeine] = createState(false)
export { caffeine }

/** Also stops the idle times of the Power page, see services/idle.ts. */
export function setCaffeineEnabled(on: boolean) {
    if (on === caffeine.peek()) return
    release(inhibitFd)
    inhibitFd = on ? inhibit("idle", "Caffeine", "block") : -1
    setCaffeine(on)
}

// ----------------------------------------------------------------------------- presets
export type Preset = "none" | "gaming" | "saver"
const [preset, setPresetState] = createState<Preset>(settings.presets.active.peek())
export { preset }

/** The part of a preset that Hyprland forgets when it restarts or reloads its config. */
function applyPresetToHyprland(p: Preset) {
    const { monitor, highRefresh, lowRefresh, changeRefresh, changeEffects } = settings.presets
    const effects = p === "none"
    if (changeEffects.peek()) {
        setConfig(
            `decoration = { blur = { enabled = ${effects} }, shadow = { enabled = ${effects} } }, ` +
                `animations = { enabled = ${p !== "gaming"} }`,
        )
    }
    if (changeRefresh.peek() && !SAFE_MODE) {
        if (p === "saver") setRefresh(monitor.peek(), "low", lowRefresh.peek())
        else setRefresh(monitor.peek(), "high", highRefresh.peek())
    }
}

/** Set while the battery preset has the screen dimmed. */
let brightnessBefore: number | null = null

/** Gaming: max performance. Saver: stretch the battery. None: back to defaults. */
export function applyPreset(p: Preset) {
    if (settings.presets.changePower.peek()) {
        setPowerProfile(p === "gaming" ? "performance" : p === "saver" ? "power-saver" : "balanced")
    }
    if (settings.presets.maxFans.peek() && hasFanControl.peek()) setFan(p === "gaming" ? "max" : "auto")
    applyPresetToHyprland(p)
    if (p === "saver") {
        if (preset.peek() !== "saver") brightnessBefore = brightness.peek()
        setBrightness(Math.min(brightness.peek(), 0.45))
    } else if (preset.peek() === "saver" && brightnessBefore !== null) {
        setBrightness(Math.max(brightness.peek(), brightnessBefore))
        brightnessBefore = null
    }
    setPresetState(p)
    settings.presets.active.set(p)
}

/** On startup. Never touches fans, power profile or brightness: those keep whatever they are set to. */
export function restorePreset() {
    const restore = () => preset.peek() !== "none" && applyPresetToHyprland(preset.peek())
    restore()
    hypr.connect("config-reloaded", restore)
}

// ----------------------------------------------------------------------------- misc
/** Sleep, restart or shut down with the tool picked in Customize. */
export function powerAction(action: "sleep" | "hibernate" | "reboot" | "poweroff", flags = "") {
    const cmd = command("power", { action: action === "sleep" ? settings.power.sleep.peek() : action })
    if (cmd && !SAFE_MODE) sh(["bash", "-c", `${cmd} ${flags}`])
}

export function screenshot(mode: "region" | "screen" = "region") {
    const dir = `${GLib.get_home_dir()}/Pictures/Screenshots`
    GLib.mkdir_with_parents(dir, 0o755)
    const output = `${dir}/${GLib.DateTime.new_now_local().format("%Y-%m-%d_%H-%M-%S")}.png`
    const file = `${GLib.get_user_runtime_dir()}/ags-screenshot.png`
    // small delay so the popup that triggered this is gone before the capture
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
        GLib.unlink(file)
        runTool("screenshot", { mode, file }).then(() => {
            // no file means the selection was cancelled
            if (exists(file)) runTool("editor", { file, output })
        })
        return GLib.SOURCE_REMOVE
    })
}

export function colorPicker() {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
        runTool("picker").then((out) => {
            const color = out.trim().split("\n").pop()
            if (color) sh(["wl-copy", color])
        })
        return GLib.SOURCE_REMOVE
    })
}

export const [uptime, setUptime] = createState("")
function updateUptime() {
    const secs = Number((readText("/proc/uptime") ?? "0").split(" ")[0])
    const h = Math.floor(secs / 3600)
    const m = Math.floor((secs % 3600) / 60)
    setUptime(h > 0 ? `${h}h ${m}m` : `${m}m`)
}
whileOpen("sidebar", 60, updateUptime)
