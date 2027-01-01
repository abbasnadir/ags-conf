// Pictures next to the bars that were picked in Customize, such as plants that hang from the top one. They become CSS for the
// same parts that styles can use, see bar/Decor.tsx, and win over what the theme has there.
import GdkPixbuf from "gi://GdkPixbuf"
import { createState } from "gnim"
import { cssUrl, isPicture, localPath, scaledImage } from "../../lib/image"
import { animated } from "../../settings/animations"
import { Edge } from "../../settings/bar"
import { settings } from "../../settings/options"
import { DecorPart } from "../../settings/types"
import { palette } from "./palette"

export type Group = "left" | "center" | "right"
export const PARTS = [1, 2, 3, 4, 5, 6]
export const USUAL_WIDTH = 120
const MOST = 600
/** Room for what swings or grows */
const AROUND = 26

/** While somebody points at parts of the shell to find their names. Then pictures stay under the mouse. */
export const [inspecting, setInspecting] = createState(false)

const placeOf = (key: string) => key.split("-") as [Edge, Group, string]

function sizeOf(path: string, wanted: number) {
    const [, width, height] = GdkPixbuf.Pixbuf.get_file_info(path)
    if (!width || !height) return null
    const scale = Math.min(wanted / width, MOST / height)
    return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

const SWINGS = [1, -0.7, 0.5, -0.33, 0.2, -0.1, 0]
const swing = (side: string, degrees: number) =>
    `@keyframes decor-swing-${side} { ${SWINGS.map((share, i) => `${Math.round((i / (SWINGS.length - 1)) * 100)}% { transform: skewX(${degrees * share}deg); }`).join(" ")} }`

function rulesOf(key: string, { image, width = USUAL_WIDTH, space = 0, mouse = "stay", windows = "stay" }: DecorPart): string[] {
    const size = isPicture(image) && sizeOf(image, width)
    if (!size) return []
    const [edge, group, n] = placeOf(key)
    const isTop = edge === "top"
    const shape = (bar = "", part = "") => `.decor.${edge}${bar} .decor-${group} .part-${n}${part} .decor-shape`
    /** Draws it back behind the bar. 1 = all of it */
    const back = (share: number) => `background-position: 0 ${Math.round(size.height * share) * (isTop ? -1 : 1)}px;`
    const ms = (time: number) => `${animated(time).peek()}ms`
    const hidden = { stay: 0, half: 0.5, hide: 1 }[windows]
    const rules = [
        `.decor.${edge} .decor-${group} .part-${n} { margin: 0 0 0 ${space}px; }`,
        // Also takes away what the theme does with this part.
        `${shape()} { min-width: ${size.width}px; min-height: ${size.height}px; background: none; background-image: ${cssUrl(scaledImage(image, MOST * 2, MOST * 2))};` +
            ` background-size: 100% 100%; background-repeat: no-repeat; ${back(0)} animation: none; transform: none; filter: none; transform-origin: 50% ${isTop ? 0 : 100}%;` +
            ` transition: background-position ${ms(900)} ease-out, transform ${ms(450)} ease-out, filter ${ms(600)} ease-out; }`,
        `${shape(".over-windows")} { ${back(hidden)} }`,
    ]
    if (mouse === "away") rules.push(`${shape("", ".touched")} { ${back(Math.max(hidden, 0.85))} }`)
    if (mouse === "grow") rules.push(`${shape("", ".touched")} { transform: scale(1.25); }`)
    if (mouse === "glow") rules.push(`${shape("", ".touched")} { filter: brightness(1.3) drop-shadow(0 0 7px alpha(${palette.peek().primary ?? "white"}, 0.75)); }`)
    if (mouse === "swing") {
        for (const side of ["left", "right"]) {
            const degrees = (side === "left") === isTop ? 6 : -6
            rules.push(
                `${shape("", `.touched.from-${side}`)} { transform: skewX(${degrees}deg); }`,
                `${shape("", `.released.from-${side}`)} { animation: decor-swing-${edge}-${side} ${ms(3000)} ease-in-out; }`,
                swing(`${edge}-${side}`, degrees),
            )
        }
    }
    return rules
}

export function decorCss(): string {
    const parts = Object.entries(settings.theme.decor.peek())
    const rules = parts.flatMap(([key, part]) => rulesOf(key, part))
    if (!rules.length) return ""
    for (const edge of new Set(parts.map(([key]) => placeOf(key)[0]))) rules.push(`.decor.${edge} .decor-parts { padding-${edge === "top" ? "bottom" : "top"}: ${AROUND}px; }`)
    return [...new Set(rules)].join("\n")
}

/** Parts that a style gives a picture, by their place. What was picked for the same place wins. */
export function partsInCss(css: string): Record<string, DecorPart> {
    const found: Record<string, DecorPart> = {}
    for (const [, selectors, body] of css.replace(/\/\*[^]*?\*\//g, "").matchAll(/(?<![^{};])([^{};]+)\{([^{}]*)\}/g)) {
        for (const selector of selectors.split(",")) {
            const [group, n] = [selector.match(/\.decor-(left|center|right)\b/)?.[1], selector.match(/\.part-([1-6])\b/)?.[1]]
            if (!group || !n) continue
            for (const edge of selector.match(/\.(top|bottom)\b/g)?.map((e) => e.slice(1)) ?? ["top", "bottom"]) {
                const key = `${edge}-${group}-${n}`
                const image = localPath(body.match(/background(?:-image)?\s*:[^;]*url\(\s*["']?([^"')]+)/)?.[1])
                const width = Number(body.match(/min-width\s*:\s*(\d+)px/)?.[1])
                const space = Number(body.match(/margin\s*:\s*\S+\s+\S+\s+\S+\s+(-?\d+)/)?.[1])
                found[key] = { ...(found[key] ?? { image: "" }), ...(image && { image }), ...(width && { width }), ...(space && { space }) }
            }
        }
    }
    return Object.fromEntries(Object.entries(found).filter(([, part]) => part.image))
}
