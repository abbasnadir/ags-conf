// Warm screen colors in the evening.
import { Process, subprocess } from "ags/process"
import { createState } from "gnim"
import { command } from "../../lib/tools"
import { endPrograms } from "../../lib/end-programs"
import { debounce } from "../../lib/util"
import { settings } from "../../settings/options"

let sunset: Process | null = null
const [nightLight, setNightLight] = createState(false)
export { nightLight }

/** Leftovers from a previous run of the shell. */
const stopStrayNightLight = () => endPrograms(["hyprsunset", "wlsunset", "gammastep"])

/** Its warmth or program changed. */
export function restartNightLight() {
    if (!nightLight.peek()) return
    setNightLightEnabled(false)
    setNightLightEnabled(true)
}

settings.nightLight.temperature.get.subscribe(debounce(400, restartNightLight))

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
