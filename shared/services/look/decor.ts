// Pictures next to the bars that were picked in Customize, such as plants that hang from the top one. They become CSS for the
// same parts that styles can use, see bar/Decor.tsx, and win over what the theme has there.
import GdkPixbuf from "gi://GdkPixbuf"
import { createState } from "gnim"
import { cssUrl, isPicture, localPath, scaledImage } from "../../lib/pictures/image"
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

/** The one that somebody points at in Customize, which has a frame then */
export const [pointed, setPointed] = createState("")

/** What was just changed about a picture in Customize: its size or place, what it does under the mouse, or while windows are open */
export type Shown = "size" | "mouse" | "windows"
/** Shows that once on the screen. */
const [played, setPlayed] = createState<{ key: string; what: Shown } | null>(null)
export { played }
export const play = (key: string, what: Shown) => setPlayed({ key, what })

export const placeOf = (key: string) => key.split("-") as [Edge, Group, string]

/** The bar ends at the right, so there only the space after a picture moves it. */
export const spaceSide = (group: string) => (group === "right" ? "right" : "left")

/** How wide it can be before it's too high */
export function mostWidth(path: string) {
    const [, width, height] = isPicture(path) ? GdkPixbuf.Pixbuf.get_file_info(path) : [null, 0, 0]
    return width && height ? Math.min(MOST, Math.floor((MOST * width) / height)) : MOST
}

function sizeOf(path: string, wanted: number) {
    const [, width, height] = GdkPixbuf.Pixbuf.get_file_info(path)
    if (!width || !height) return null
    const scale = Math.min(wanted / width, MOST / height)
    return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

const SWINGS = [0, 1, -0.7, 0.5, -0.33, 0.2, -0.1, 0]
const swing = (side: string, degrees: number) =>
    `@keyframes decor-swing-${side} { ${SWINGS.map((share, i) => `${Math.round((i / (SWINGS.length - 1)) * 100)}% { transform: skewX(${degrees * share}deg); }`).join(" ")} }`

function rulesOf(key: string, { image, width = USUAL_WIDTH, space = 0, mouse = "stay", windows = "stay", hidden: isGone }: DecorPart): string[] {
    if (isGone) {
        const [edge, group, n] = placeOf(key)
        const part = `.decor.${edge} .decor-${group} .part-${n}`
        return [`${part} { margin: 0; }`, `${part} .decor-shape { min-width: 0; min-height: 0; background: none; animation: none; }`]
    }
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
        `.decor.${edge} .decor-${group} .part-${n} { margin-${spaceSide(group)}: ${space}px; }`,
        // Also takes away what the theme does with this part.
        `${shape()} { min-width: ${size.width}px; min-height: ${size.height}px; background: none; background-image: ${cssUrl(scaledImage(image, MOST * 2, MOST * 2))};` +
            ` background-size: 100% 100%; background-repeat: no-repeat; ${back(0)} animation: none; transform: none; transform-origin: 50% ${isTop ? 0 : 100}%;` +
            ` transition: background-position ${ms(900)} ease-out, transform ${ms(450)} ease-out, filter ${ms(600)} ease-out; }`,
        `${shape(".over-windows")} { ${back(hidden)} }`,
    ]
    if (mouse === "away") rules.push(`${shape("", ".touched")} { ${back(Math.max(hidden, 0.85))} }`)
    if (mouse === "grow") rules.push(`${shape("", ".touched")} { transform: scale(1.25); }`)
    if (mouse !== "glow") rules.push(`${shape("", ".touched")} { filter: none; }`)
    else rules.push(`${shape("", ".touched")} { filter: brightness(1.3) drop-shadow(0 0 7px alpha(${palette.peek().primary ?? "white"}, 0.75)); }`)
    if (mouse === "swing") {
        for (const side of ["left", "right"]) {
            const degrees = (side === "left") === isTop ? 6 : -6
            rules.push(
                // It has this class until some time after the mouse left, so it swings out.
                `${shape("", `.from-${side}`)} { animation: decor-swing-${edge}-${side} ${ms(3000)} ease-in-out; }`,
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

const has = (body: string, property: string) => new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*(?!none)`).test(body)

/** What a style does with a part under the mouse, as the option that is closest to it */
function effectOf(body: string): DecorPart["mouse"] {
    if (has(body, "background-position")) return "away"
    if (has(body, "filter")) return "glow"
    if (/(?:^|;)\s*transform\s*:\s*scale/.test(body)) return "grow"
    return has(body, "transform") || has(body, "animation(?:-name)?") ? "swing" : undefined
}

/** Parts that a style gives a picture, by their place, with the options that are closest to what it does with them */
export function partsInCss(css: string): Record<string, DecorPart> {
    const found: Record<string, DecorPart & { height?: number }> = {}
    const effects: { edges: string[]; group?: string; n?: string; isMouse: boolean; body: string }[] = []
    for (const [, selectors, body] of css.replace(/\/\*[^]*?\*\//g, "").matchAll(/(?<![^{};])([^{};]+)\{([^{}]*)\}/g)) {
        for (const selector of selectors.split(",")) {
            const [group, n] = [selector.match(/\.decor-(left|center|right)\b/)?.[1], selector.match(/\.part-([1-6])\b/)?.[1]]
            const edges = selector.match(/\.(top|bottom)\b/g)?.map((e) => e.slice(1)) ?? ["top", "bottom"]
            const state = selector.match(/\.(touched|released|over-windows)\b/)?.[1]
            if (state && /\.decor-shape\b/.test(selector)) effects.push({ edges, group, n, isMouse: state !== "over-windows", body })
            if (state || !group || !n) continue
            for (const edge of edges) {
                const key = `${edge}-${group}-${n}`
                const image = localPath(body.match(/background(?:-image)?\s*:[^;]*url\(\s*["']?([^"')]+)/)?.[1])
                const width = Number(body.match(/min-width\s*:\s*(\d+)px/)?.[1])
                const height = Number(body.match(/min-height\s*:\s*(\d+)px/)?.[1])
                const margins = body.match(/margin\s*:\s*\S+\s+(-?\d+)\S*\s+\S+\s+(-?\d+)/)
                const space = Number(margins?.[spaceSide(group) === "right" ? 1 : 2])
                found[key] = { ...(found[key] ?? { image: "" }), ...(image && { image }), ...(width && { width }), ...(height && { height }), ...(space && { space }) }
            }
        }
    }
    return Object.fromEntries(
        Object.entries(found).flatMap(([key, { height, ...part }]) => {
            if (!part.image) return []
            const [edge, group, n] = placeOf(key)
            const own = effects.filter((e) => e.edges.includes(edge) && (!e.group || e.group === group) && (!e.n || e.n === n))
            const mouse = own.filter((e) => e.isMouse).map((e) => effectOf(e.body))
            const moved = own.filter((e) => !e.isMouse).map((e) => Math.abs(Number(e.body.match(/background-position\s*:\s*\S+\s+(-?\d+)px/)?.[1] ?? 0)))
            const share = Math.max(0, ...moved) / (height || USUAL_WIDTH)
            return [
                [
                    key,
                    {
                        ...part,
                        mouse: (["away", "glow", "grow", "swing"] as const).find((e) => mouse.includes(e)) ?? "stay",
                        windows: share > 0.8 ? "hide" : share > 0 ? "half" : "stay",
                    } satisfies DecorPart,
                ],
            ]
        }),
    )
}
