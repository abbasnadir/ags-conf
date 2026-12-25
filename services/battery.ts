// How the battery level looks. Everything that shows it uses the same color.
import { createComputed } from "gnim"
import { BarEdge, edgeOptions, settings } from "../lib/settings"
import { slotModules, hasBar } from "../widget/bar/layout"
import { batteryPercent, batteryPresent } from "./status"
import { palette, pictureLayers } from "./theme"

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

const percent = (v: number) => `${(Math.min(1, Math.max(0, v)) * 100).toFixed(2)}%`

/** Style of the line under the battery icon. */
export const batteryLineCss = createComputed(() => {
    const c = batteryColor()
    const p = percent(batteryPercent())
    return c ? `background-image: linear-gradient(to right, ${c} ${p}, alpha(${c}, 0.28) ${p});` : ""
})

const pictures = { top: pictureLayers("top"), bottom: pictureLayers("bottom") }
const styles = { top: edgeOptions("top").style, bottom: edgeOptions("bottom").style }

/** The bar with the battery icon shows the charge, or the only bar there is. */
const chargeEdge = createComputed<BarEdge>(() => {
    const layout = settings.bar.modules()
    const withIcon = (["top", "bottom"] as const).find((e) =>
        (["left", "center", "right"] as const).some((s) => slotModules(layout, `${e}-${s}`).includes("status")),
    )
    return withIcon ?? (hasBar("top")() ? "top" : "bottom")
})

/** Fills the background of a bar up to the charge level. */
export const chargeFillCss = (edge: BarEdge) =>
    createComputed(() => {
        const c = batteryColor()
        // Islands have no background to fill.
        if (!c || !settings.batteryStrip.enabled() || chargeEdge() !== edge || styles[edge]() === "islands") return ""
        const p = batteryPercent()
        // The end of the charge is marked, except when it is the end of the bar.
        const mark = p < 0.995 ? `, ${c} ${percent(p - 0.0015)}, ${c} ${percent(p)}, alpha(${c}, 0.06) ${percent(p)}` : ""
        const picture = pictures[edge]()
        return (
            `background-image: linear-gradient(to right, alpha(${c}, 0.12), alpha(${c}, 0.38) ${percent(p - 0.0015)}${mark})` +
            (picture ? `, ${picture}; background-size: 100% 100%, 100% 100%, cover;` : ";")
        )
    })
