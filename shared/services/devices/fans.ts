// Fans. Linux has no service for them, and what can be changed depends on the driver:
// - Many laptops only have a mode, automatic or full speed. The shell switches that itself when it may write the
//   driver's file, which needs the udev rule from docs/troubleshooting.md.
// - Others have a speed. CoolerControl does that, with curves, and then the shell leaves the fans to it.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { openLink } from "../../lib/tools"
import { exists, isWritable, readText, sh, which, writeSysfs } from "../../lib/util"
import { settings } from "../../settings/options"
import { findHwmon, hwmons, listDir } from "./hardware"

export type FanMode = "auto" | "max"

// These laptop drivers all use pwm1_enable = 0 for full speed and 2 for automatic.
export const fanHwmon = findHwmon(["hp", "thinkpad", "asus"])
export const detectedFanPath =
    fanHwmon && exists(`${fanHwmon}/pwm1_enable`) ? `${fanHwmon}/pwm1_enable` : ""

/**
 * How a fan file is saved: "hwmon3" can be another chip after a restart, so those are kept as
 * "driver/file". Null when it isn't a file in /sys.
 */
export function fanFile(text: string): string | null {
    const typed = text.trim()
    if (/^\w+\/pwm\d+_enable$/.test(typed)) return findHwmon([typed.split("/")[0]]) ? typed : null
    const path = typed && Gio.File.new_for_path(typed).get_path()
    if (!path?.startsWith("/sys/") || !exists(path)) return null
    const chip = path.match(/\/(hwmon\d+)\/([^/]+)$/)
    const name = chip && readText(`/sys/class/hwmon/${chip[1]}/name`)
    return name ? `${name}/${chip[2]}` : path
}

const savedFan = settings.hardware.fanPath
if (/\/hwmon\d+\//.test(savedFan.peek())) savedFan.set(fanFile(savedFan.peek()) ?? "")

const pwmOf = (custom: string) => {
    const [driver, file] = custom.split("/")
    const dir = custom && !custom.startsWith("/") ? findHwmon([driver]) : null
    const path = dir ? `${dir}/${file}` : custom || detectedFanPath
    return path && exists(path) ? path : null
}
const pwm = () => pwmOf(settings.hardware.fanPath.peek())

/** Some drivers only report the speed, then not even root can write the file. */
function canBeSet(path: string) {
    try {
        const mode = Gio.File.new_for_path(path).query_info("unix::mode", Gio.FileQueryInfoFlags.NONE, null)
        return (mode.get_attribute_uint32("unix::mode") & 0o200) !== 0
    } catch {
        return false
    }
}

/** Whether this PC has a fan that takes any speed, "pwm1" next to its mode in "pwm1_enable" */
export const hasFanSpeeds = hwmons.some(({ dir }) =>
    listDir(dir).some((file) => /^pwm\d+$/.test(file) && canBeSet(`${dir}/${file}`)),
)
export const hasCoolerControl = hasFanSpeeds && (which("coolercontrol") || which("coolercontrold"))

/** Its app, or the same as a web page when only the service is installed */
export const openCoolerControl = () =>
    which("coolercontrol") ? void sh(["setsid", "-f", "coolercontrol"]) : openLink("http://localhost:11987")

export const hasFanControl = settings.hardware.fanPath.get((p) => !hasCoolerControl && isWritable(pwmOf(p) ?? ""))

const readFanMode = (): FanMode => {
    const path = pwm()
    return path && readText(path) === settings.hardware.fanMax.peek() ? "max" : "auto"
}
const [fanMode, setFanMode] = createState<FanMode>(readFanMode())
export { fanMode }

export function setFan(mode: FanMode) {
    const path = pwm()
    if (!path || hasCoolerControl) return false
    const ok = writeSysfs(path, (mode === "max" ? settings.hardware.fanMax : settings.hardware.fanAuto).peek())
    if (ok) setFanMode(mode)
    if (mode === "max") keepMax()
    return ok
}

let keeping = false

/** Some HP firmware drops back to auto after ~2 min; re-assert max while it's selected. */
function keepMax() {
    if (keeping) return
    keeping = true
    GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 60, () => {
        keeping = fanMode.peek() === "max"
        if (keeping && readFanMode() !== "max") setFan("max")
        return keeping
    })
}
if (fanMode.peek() === "max" && !hasCoolerControl) keepMax()
