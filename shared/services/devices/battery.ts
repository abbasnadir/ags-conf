// Battery level, icon and color. Everything that shows the battery uses these.
import AstalBattery from "gi://AstalBattery"
import { createBinding, createComputed } from "gnim"
import { settings } from "../../settings/options"
import { palette } from "../look/palette"

export const battery = AstalBattery.get_default()

export const batteryPresent = createBinding(battery, "isPresent")
export const batteryPercent = createBinding(battery, "percentage")
const batteryCharging = createBinding(battery, "charging")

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

/** Null when nothing should be colored. */
const level = createComputed<Level | null>(() => {
    const p = batteryPercent()
    if (!batteryPresent() || (p >= 0.995 && !settings.battery.colorFull())) return null
    return p >= 0.5 ? "good" : p >= 0.2 ? "mid" : "low"
})

/** Color of the current level, or "" for none. */
export const batteryColor = createComputed(() => {
    const l = level()
    if (!l) return ""
    // Low is red either way, or it would be easy to miss.
    if (l !== "low" && settings.battery.colors() === "theme") return palette()[ROLES[l]] ?? ""
    return HEALTH[settings.theme.mode()][l]
})
