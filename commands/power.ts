// Power menu, screen, staying awake and the gaming and battery modes.
import { runPower, setScreen } from "../shared/services/power/actions"
import { pressed } from "../shared/services/power/buttons"
import { caffeine, setCaffeineEnabled } from "../shared/services/power/caffeine"
import { applyPreset, Preset } from "../shared/services/power/presets"
import { Commands } from "./types"

export const powerCommands: Commands = {
    power: (action) => (runPower(action) ? "ok" : `unknown action "${action}"`),
    /** Hyprland sends this when a power button is pressed or the lid closes. */
    button: (name) => pressed(name),
    screen: (state) => void setScreen(state !== "off"),
    caffeine: (state) => setCaffeineEnabled(state ? state === "on" : !caffeine.peek()),
    preset: (name = "none") => applyPreset(name as Preset),
}
