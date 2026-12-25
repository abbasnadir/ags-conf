// Warm screen colors in the evening.
import { Process, subprocess } from "ags/process"
import { createState } from "gnim"
import { command } from "../../lib/tools"
import { sh } from "../../lib/util"
import { settings } from "../../settings/options"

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
