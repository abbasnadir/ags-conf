// Screen brightness.
import { monitorFile } from "ags/file"
import Gio from "gi://Gio"
import { createState } from "gnim"
import { runTool } from "../../lib/tools"
import { readText, SAFE_MODE } from "../../lib/util"
import { settings } from "../../settings/options"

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
