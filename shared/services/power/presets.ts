// Gaming and Battery mode.
import { createState } from "gnim"
import { hypr, setConfig, setRefresh } from "../../lib/hyprland"
import { SAFE_MODE } from "../../lib/util"
import { settings } from "../../settings/options"
import { brightness, setBrightness } from "../devices/brightness"
import { hasFanControl, setFan } from "../devices/fans"
import { setPowerProfile } from "../devices/power-profile"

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
