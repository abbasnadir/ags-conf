import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { createState } from "gnim"
import { subprocess, Process } from "ags/process"
import { monitorFile } from "ags/file"
import { settings } from "../lib/settings"
import { readText, sh, which } from "../lib/util"
import { setConfig, setMonitorMode } from "../lib/hypr"
import { setFan, setPowerProfile } from "./laptop"

// ----------------------------------------------------------------------------- brightness
function findBacklight() {
    try {
        const en = Gio.File.new_for_path("/sys/class/backlight").enumerate_children(
            "standard::name",
            Gio.FileQueryInfoFlags.NONE,
            null,
        )
        const info = en.next_file(null)
        return info ? `/sys/class/backlight/${info.get_name()}` : null
    } catch {
        return null
    }
}

const BACKLIGHT = findBacklight()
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
    sh(["brightnessctl", "-q", "set", `${Math.round(v * 100)}%`])
}

// ----------------------------------------------------------------------------- night light
let sunset: Process | null = null
const [nightLight, setNightLight] = createState(false)
export { nightLight }

export function setNightLightEnabled(on: boolean) {
    if (on === nightLight.peek()) return
    if (on) {
        sh(["pkill", "-x", "hyprsunset"]).finally(() => {
            sunset = subprocess(
                ["hyprsunset", "-t", String(settings.nightLight.temperature.peek())],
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
        sh(["pkill", "-x", "hyprsunset"])
        setNightLight(false)
    }
}

// ----------------------------------------------------------------------------- caffeine
let inhibitor: Process | null = null
const [caffeine, setCaffeine] = createState(false)
export { caffeine }

export function setCaffeineEnabled(on: boolean) {
    if (on === caffeine.peek()) return
    if (on) {
        inhibitor = subprocess(
            ["systemd-inhibit", "--what=idle:sleep", "--who=ags-shell", "--why=Caffeine", "sleep", "infinity"],
            () => {},
            () => {},
        )
        inhibitor.connect("exit", () => {
            inhibitor = null
            setCaffeine(false)
        })
        setCaffeine(true)
    } else {
        inhibitor?.kill()
        inhibitor = null
        setCaffeine(false)
    }
}

// ----------------------------------------------------------------------------- presets
export type Preset = "none" | "gaming" | "saver"
const [preset, setPresetState] = createState<Preset>(settings.presets.active.peek())
export { preset }

/** Gaming: max performance. Saver: stretch the battery. None: back to defaults. */
export function applyPreset(p: Preset) {
    const { monitor, highRefresh, lowRefresh } = settings.presets
    switch (p) {
        case "gaming":
            setPowerProfile("performance")
            setFan("max")
            setConfig("decoration = { blur = { enabled = false }, shadow = { enabled = false } }, animations = { enabled = false }")
            setMonitorMode(monitor.peek(), highRefresh.peek())
            break
        case "saver":
            setPowerProfile("power-saver")
            setFan("auto")
            setConfig("decoration = { blur = { enabled = false }, shadow = { enabled = false } }, animations = { enabled = true }")
            setMonitorMode(monitor.peek(), lowRefresh.peek())
            setBrightness(Math.min(brightness.peek(), 0.45))
            break
        default:
            setPowerProfile("balanced")
            setFan("auto")
            setConfig("decoration = { blur = { enabled = true }, shadow = { enabled = true } }, animations = { enabled = true }")
            setMonitorMode(monitor.peek(), highRefresh.peek())
    }
    setPresetState(p)
    settings.presets.active.set(p)
}

// ----------------------------------------------------------------------------- misc
export function screenshot(mode: "region" | "screen" = "region") {
    const dir = `${GLib.get_home_dir()}/Pictures/Screenshots`
    GLib.mkdir_with_parents(dir, 0o755)
    const file = `${dir}/${GLib.DateTime.new_now_local().format("%Y-%m-%d_%H-%M-%S")}.png`
    const grab = mode === "region" ? `grim -g "$(slurp -d)" -` : "grim -"
    const edit = which("satty") ? `satty --filename - --output-filename ${file} --copy-command wl-copy` : `tee ${file} | wl-copy`
    // small delay so the popup that triggered this is gone before the capture
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
        sh(["bash", "-c", `${grab} | ${edit}`])
        return GLib.SOURCE_REMOVE
    })
}

export function colorPicker() {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
        sh(["hyprpicker", "-a"])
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
updateUptime()
GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 60, () => (updateUptime(), GLib.SOURCE_CONTINUE))
