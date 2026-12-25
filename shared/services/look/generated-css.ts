// Styles that depend on settings: item colors, the AI chat's look and background pictures.
// Everything that is always the same belongs in styles/ instead.
import { createComputed } from "gnim"
import { parseHex } from "../../lib/color"
import { cssUrl, isPicture, scaledImage } from "../../lib/image"
import { settings } from "../../settings/options"
import { Surface } from "../../settings/types"
import { palette } from "./palette"

/** Colors picked for single bar items. Their widgets are named "item-<id>". */
export function itemCss() {
    const rules: string[] = []
    for (const [id, options] of Object.entries(settings.bar.items.peek())) {
        const name = `#item-${id.replace(/\W/g, "")}`
        const box = `${name}.bar-group, ${name}.bar-button, ${name}.active-window, ${name} .bar-group`
        const color = parseHex(String(options?.color ?? ""))
        const background = parseHex(String(options?.background ?? ""))
        if (color) rules.push(`${name}, ${name} label, ${name} .icon { color: ${color}; }`)
        if (background) rules.push(`${box} { background: ${background}; }`)
        else if (options?.background === "none") rules.push(`${box} { background: none; }`)
    }
    return rules.join("\n")
}

/** Widgets behind each surface. Islands have no background of their own. */
const SURFACES: Record<Surface, string> = {
    top: ".bar.top:not(.islands)",
    bottom: ".bar.bottom:not(.islands)",
    sidebar: "#sidebar .popup-surface",
    overview: "#overview .popup-surface",
    media: "#media .popup-surface",
    settings: "#settings .popup-surface",
    ai: ".ai-panel",
}

/** The AI chat has a look of its own, because it stays on top of other windows. */
export function aiCss() {
    const { opacity, background, radius, border } = settings.ai.look
    const color = parseHex(background.peek()) ?? palette.peek().surface_container
    if (!color) return ""
    return (
        `.ai-panel { background-color: alpha(${color}, ${opacity.peek()}); border-radius: ${radius.peek()}px;` +
        `${border.peek() ? "" : " border-color: transparent;"} }`
    )
}

/** CSS background layers with the picture of a surface, "" without one. */
export const pictureLayers = (surface: Surface) =>
    createComputed(() => {
        const { image, strength = 0.5 } = settings.theme.pictures()[surface] ?? {}
        const path = image === "wallpaper" ? settings.wallpaper.current() : image
        const color = palette().surface
        if (!color || !isPicture(path)) return ""
        const tint = `alpha(${color}, ${(1 - strength).toFixed(2)})`
        return `linear-gradient(${tint}, ${tint}), ${cssUrl(scaledImage(path, 1920, 1200))}`
    })
const pictures = Object.fromEntries(
    (Object.keys(SURFACES) as Surface[]).map((s) => [s, pictureLayers(s)]),
) as Record<Surface, ReturnType<typeof pictureLayers>>

export function pictureCss() {
    return (Object.keys(SURFACES) as Surface[])
        .filter((s) => pictures[s].peek())
        .map((s) => `${SURFACES[s]} { background-image: ${pictures[s].peek()}; background-size: 100% 100%, cover; background-position: center; }`)
        .join("\n")
}
