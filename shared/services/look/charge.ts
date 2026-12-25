// Draws the battery level: the line under the battery icon and the fill of the whole bar with its corners.
import { createComputed } from "gnim"
import { batteryColor, batteryPercent } from "../devices/battery"
import { pictureLayers } from "./generated-css"
import { edgeOptions, hasBar, slotModules } from "../../settings/bar"
import { settings } from "../../settings/options"
import { BarEdge } from "../../settings/types"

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

type Fill = {
    color: string
    /** Place on the bar from 0 to 1, and how strong the color is there */
    stops: [number, number][]
}

/** The colors on the background of a bar, up to the charge level. Null when it has none. */
export const chargeFill = (edge: BarEdge) =>
    createComputed<Fill | null>(() => {
        const color = batteryColor()
        // Islands have no background to fill.
        if (!color || !settings.batteryStrip.enabled() || chargeEdge() !== edge || styles[edge]() === "islands") return null
        const p = Math.min(1, Math.max(0, batteryPercent()))
        const end = Math.max(0, p - 0.0015)
        const stops: Fill["stops"] = [[0, 0.12], [end, 0.38]]
        // The end of the charge is marked, except when it is the end of the bar.
        if (p < 0.995) stops.push([end, 1], [p, 1], [p, 0.06], [1, 0.06])
        return { color, stops }
    })

/** The same as a style for the bar. */
export const chargeFillCss = (edge: BarEdge) => {
    const fill = chargeFill(edge)
    return createComputed(() => {
        const f = fill()
        if (!f) return ""
        const stops = f.stops.map(([at, alpha]) => `alpha(${f.color}, ${alpha}) ${percent(at)}`).join(", ")
        const picture = pictures[edge]()
        return (
            `background-image: linear-gradient(to right, ${stops})` +
            (picture ? `, ${picture}; background-size: 100% 100%, 100% 100%, cover; background-repeat: no-repeat;` : ";")
        )
    })
}
