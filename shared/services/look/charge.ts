// Draws the battery level: the line under the battery icon and the fill of the whole bar with its corners.
import { createComputed } from "gnim"
import { batteryColor, batteryEmptyColor, batteryPercent, batterySecondColor } from "../devices/battery"
import { edgeOptions, hasBar, slotModules } from "../../settings/bar"
import { settings } from "../../settings/options"
import { BarEdge } from "../../settings/types"
import { background, layersCss } from "./surface-css"

const percent = (v: number) => `${(Math.min(1, Math.max(0, v)) * 100).toFixed(2)}%`

/** Style of the line under the battery icon. */
export const batteryLineCss = createComputed(() => {
    const c = batteryColor()
    const p = percent(batteryPercent())
    if (!c) return ""
    const empty = batteryEmptyColor() ?? `alpha(${c}, 0.28)`
    return (
        `min-height: ${Number(settings.battery.lineHeight())}px; ` +
        `background-image: linear-gradient(to right, ${c} 0%, ${batterySecondColor()} ${p}, ${empty} ${p});`
    )
})

const styles = { top: edgeOptions("top").style, bottom: edgeOptions("bottom").style }

/** The bar with the battery icon shows the charge, or the only bar there is. */
const chargeEdge = createComputed<BarEdge>(() => {
    const layout = settings.bar.modules()
    const withIcon = (["top", "bottom"] as const).find((e) =>
        (["left", "center", "right"] as const).some((s) => slotModules(layout, `${e}-${s}`).includes("status")),
    )
    return withIcon ?? (hasBar("top")() ? "top" : "bottom")
})

/** Place on the bar from 0 to 1, the color there, and how strong it is */
export type ChargeStop = [at: number, color: string, alpha: number]

/** The colors on the background of a bar, up to the charge level. Null when it has none. */
export const chargeFill = (edge: BarEdge) =>
    createComputed<ChargeStop[] | null>(() => {
        const color = batteryColor()
        // Islands have no background to fill.
        if (!color || !settings.batteryStrip.enabled() || chargeEdge() !== edge || styles[edge]() === "islands") return null
        const p = Math.min(1, Math.max(0, batteryPercent()))
        const end = Math.max(0, p - 0.0015)
        const second = batterySecondColor()
        const empty = batteryEmptyColor()
        const strong = (alpha: number) => Math.min(1, alpha * settings.batteryStrip.strength())
        const stops: ChargeStop[] = [[0, color, strong(0.12)], [end, second, strong(0.38)]]
        // The end of the charge is marked, except when it is the end of the bar.
        if (p < 0.995) {
            const rest = strong(empty ? 0.25 : 0.06)
            stops.push([end, second, 1], [p, second, 1], [p, empty ?? second, rest], [1, empty ?? second, rest])
        }
        return stops
    })

/** The same as a style for the bar. */
export const chargeFillCss = (edge: BarEdge) => {
    const fill = chargeFill(edge)
    return createComputed(() => {
        const f = fill()
        if (!f) return ""
        const stops = f.map(([at, color, alpha]) => `alpha(${color}, ${alpha.toFixed(3)}) ${percent(at)}`).join(", ")
        return layersCss([{ image: `linear-gradient(to right, ${stops})` }, ...background(edge, "surface").layers])
    })
}
