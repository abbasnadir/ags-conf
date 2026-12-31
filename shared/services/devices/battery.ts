// Battery level, icon and color. Everything that shows the battery uses these.
import AstalBattery from "gi://AstalBattery"
import { Accessor, createBinding, createComputed } from "gnim"
import { parseHex } from "../../lib/color"
import { itemOption } from "../../settings/bar"
import { settings } from "../../settings/options"
import { Option } from "../../settings/store"
import { BatteryColors, BatterySet } from "../../settings/types"
import { palette } from "../look/palette"

// Without UPower there is none. An empty one says that no battery is there.
export const battery = AstalBattery.get_default() ?? new AstalBattery.Device()

export const batteryPresent = createBinding(battery, "isPresent")
export const batteryPercent = createBinding(battery, "percentage")
export const batteryCharging = createBinding(battery, "charging")

export const batteryIcon = createComputed(() => {
    const p = batteryPercent()
    if (batteryCharging()) return "battery_charging_full"
    if (p > 0.95) return "battery_full"
    const bars = Math.min(6, Math.max(0, Math.floor(p * 7)))
    return bars === 0 ? "battery_alert" : `battery_${bars}_bar`
})

type Level = "good" | "mid" | "low"

const HEALTH: Record<"dark" | "light", Record<Level, string>> = {
    dark: { good: "#6fdc8c", mid: "#f4c542", low: "#ff6b5e" },
    light: { good: "#1f8a42", mid: "#a86f00", low: "#c9302c" },
}
const ROLES = { good: "primary", mid: "tertiary" }

const { colors, own, medium, low, colorFull } = settings.battery

/** The color of a level in a set, as long as no other one is picked. */
export const usualColor = (level: Level, set: Accessor<BatterySet> = colors.get) =>
    createComputed(() => {
        // Low is red either way, or it would be easy to miss.
        if (level !== "low" && set() === "theme") return palette()[ROLES[level]] ?? ""
        return HEALTH[settings.theme.mode()][level]
    })
const USUAL = { good: usualColor("good"), mid: usualColor("mid"), low: usualColor("low") }

/** Color that was picked for the set in use, "" for the usual one. */
export function pickedColor(key: keyof BatteryColors): Option<string> {
    const get = createComputed(() => own()[colors()]?.[key] ?? "")
    const set = (value: string) => {
        const id = colors.peek()
        own.set({ ...own.peek(), [id]: { ...own.peek()[id], [key]: value || undefined } })
    }
    return Object.assign(() => get(), { get, peek: () => get.peek(), set })
}
const picked = (key: keyof BatteryColors) => parseHex(own()[colors()]?.[key] ?? "")

/** Null when nothing should be colored. */
const level = createComputed<Level | null>(() => {
    const p = batteryPercent()
    if (!batteryPresent() || (p >= 0.995 && !colorFull())) return null
    if (p * 100 < low()) return "low"
    return p * 100 < medium() ? "mid" : "good"
})

/** Color of the current level, or "" for none. */
export const batteryColor = createComputed(() => {
    const l = level()
    if (!l) return ""
    return (batteryCharging() && picked("charging")) || picked(l) || USUAL[l]()
})

const statusColor = itemOption("status", "color", "")
const iconColored = createComputed(() => settings.battery.colorIcon() ?? statusColor() === "")
/** Whether the icon and the percentage have the color of the charge. */
export const colorIcon: Option<boolean> = Object.assign(() => iconColored(), {
    get: iconColored,
    peek: () => iconColored.peek(),
    set: settings.battery.colorIcon.set,
})

/** What the charge fades into, the same color without a second one. */
export const batterySecondColor = createComputed(() => picked("second") ?? batteryColor())

/** For the part that is used up, null when none is picked. */
export const batteryEmptyColor = createComputed(() => picked("empty"))

/** For the end of the charge, null when it isn't marked. */
export const batteryHeadColor = createComputed(() =>
    own()[colors()]?.head === "none" ? null : (picked("head") ?? batterySecondColor()),
)
/** Without a color of its own, the end only stands out where the rest is see-through. */
export const headPicked = createComputed(() => picked("head") !== null)
