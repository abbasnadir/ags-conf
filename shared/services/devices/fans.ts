// Fan mode. Linux has no service for fans, so this only shows up when the driver's file can be written,
// which needs the udev rule from the README.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { exists, isWritable, readText, writeSysfs } from "../../lib/util"
import { settings } from "../../settings/options"
import { findHwmon } from "./hardware"

// Linux has no service for fans, so this is an extra: it only shows up when the driver's file can be
// written, which needs the udev rule from the README.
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

export const hasFanControl = settings.hardware.fanPath.get((p) => isWritable(pwmOf(p) ?? ""))

const readFanMode = (): FanMode => {
    const path = pwm()
    return path && readText(path) === settings.hardware.fanMax.peek() ? "max" : "auto"
}
const [fanMode, setFanMode] = createState<FanMode>(readFanMode())
export { fanMode }

export function setFan(mode: FanMode) {
    const path = pwm()
    if (!path) return false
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
if (fanMode.peek() === "max") keepMax()
