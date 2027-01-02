// Draws the battery level: the line under the battery icon and the fill of the whole bar with its corners.
import { createComputed } from "gnim"
import { batteryColor, batteryEmptyColor, batteryHeadColor, batteryPercent, batterySecondColor, headPicked } from "../../devices/battery"
import { edgeOptions, hasBar, slotModules } from "../../../settings/bar"
import { settings } from "../../../settings/options"
import { BarEdge } from "../../../settings/types"
import { background, layersCss } from "./surface-css"

const percent = (v: number) => `${(Math.min(1, Math.max(0, v)) * 100).toFixed(2)}%`

/** Place for a gradient, `px` to the right of it */
const place = (at: number, px: number) => (px ? `calc(${percent(at)} ${px < 0 ? "-" : "+"} ${Math.abs(px)}px)` : percent(at))

/** Style of the line under the battery icon. */
export const batteryLineCss = createComputed(() => {
    const c = batteryColor()
    const p = batteryPercent()
    if (!c) return ""
    const second = batterySecondColor()
    const head = headPicked() ? batteryHeadColor() : null
    const empty = batteryEmptyColor() ?? `alpha(${c}, 0.28)`
    const stops = [`${c} 0%`]
    if (head) {
        // The line is short, so a long head would be all of it.
        const start = place(p, -Math.min(8, settings.battery.headSize()))
        stops.push(`${second} ${start}`)
        if (settings.battery.headShape() === "line") stops.push(`${head} ${start}`)
        stops.push(`${head} ${percent(p)}`)
    } else stops.push(`${second} ${percent(p)}`)
    stops.push(`${empty} ${percent(p)}`)
    return `min-height: ${Number(settings.battery.lineHeight())}px; background-image: linear-gradient(to right, ${stops.join(", ")});`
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

/** Place on the bar from 0 to 1, the color there, how strong it is, and pixels to the right of that place */
export type ChargeStop = [at: number, color: string, alpha: number, px?: number]

/** The colors on the background of a bar, up to the charge level. Null when it has none. */
export const chargeFill = (edge: BarEdge) =>
    createComputed<ChargeStop[] | null>(() => {
        const color = batteryColor()
        // Islands have no background to fill.
        if (!color || !settings.batteryStrip.enabled() || chargeEdge() !== edge || styles[edge]() === "islands") return null
        const p = Math.min(1, Math.max(0, batteryPercent()))
        const second = batterySecondColor()
        const empty = batteryEmptyColor()
        // The end of the charge is marked, except when it is the end of the bar.
        const head = p < 0.995 ? batteryHeadColor() : null
        const start = head ? -settings.battery.headSize() : 0
        const strong = (alpha: number) => Math.min(1, alpha * settings.batteryStrip.strength())
        const stops: ChargeStop[] = [[0, color, strong(0.12)], [p, second, strong(0.38), start]]
        if (head) {
            if (settings.battery.headShape() === "line") stops.push([p, head, 1, start])
            stops.push([p, head, 1])
        }
        if (p < 0.995) {
            const rest = strong(empty ? 0.25 : 0.06)
            stops.push([p, empty ?? second, rest], [1, empty ?? second, rest])
        }
        return stops
    })

/** The same as a style for the bar. */
export const chargeFillCss = (edge: BarEdge) => {
    const fill = chargeFill(edge)
    return createComputed(() => {
        const f = fill()
        if (!f) return ""
        const stops = f.map(([at, color, alpha, px = 0]) => `alpha(${color}, ${alpha.toFixed(3)}) ${place(at, px)}`).join(", ")
        return layersCss([{ image: `linear-gradient(to right, ${stops})` }, ...background(edge, "surface").layers])
    })
}
