// Styles that depend on settings: item colors, the AI chat's look and background pictures.
// Everything that is always the same belongs in styles/ instead.
import { createComputed } from "gnim"
import { parseHex } from "../../lib/color"
import { cssUrl, isPicture, scaledImage } from "../../lib/image"
import { clock } from "../../settings/clock"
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
    rules.push(`#item-clock .clock-time { font-size: ${Number(clock.timeSize.peek())}px; font-weight: ${Number(clock.weight.peek())}; }`)
    rules.push(`#item-clock .clock-date { font-size: ${Number(clock.dateSize.peek())}px; }`)
    return rules.join("\n")
}

/**
 * Widgets behind each surface, and the color that covers the picture. It has to be the usual background,
 * so that text stays readable. Islands have no background of their own.
 */
const SURFACES: Record<Surface, Record<string, string>> = {
    top: { ".bar.top:not(.islands)": "surface" },
    bottom: { ".bar.bottom:not(.islands)": "surface" },
    sidebar: { "#sidebar .popup-surface": "surface" },
    overview: { "#overview .popup-surface": "surface" },
    media: { "#media .popup-surface": "surface" },
    settings: { "#settings .popup-surface": "surface" },
    ai: { ".ai-panel": "surface" },
    wifi: { ".tile.wifi": "surface_container_high", ".tile.wifi.active": "primary" },
    bluetooth: { ".tile.bluetooth": "surface_container_high", ".tile.bluetooth.active": "primary" },
    toggles: { ".round-toggle": "surface_container_high", ".round-toggle.active": "secondary_container" },
    sliders: { ".sidebar .sliders": "surface_container_low" },
    player: { ".sidebar-media": "surface_container_low" },
    performance: { ".laptop-card": "surface_container_low" },
    tabs: { ".tabs-card": "surface_container_low" },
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
export const pictureLayers = (surface: Surface, tintColor = "surface") =>
    createComputed(() => {
        const { image, strength = 0.5 } = settings.theme.pictures()[surface] ?? {}
        const path = image === "wallpaper" ? settings.wallpaper.current() : image
        const color = palette()[tintColor]
        if (!color || !isPicture(path)) return ""
        const tint = `alpha(${color}, ${(1 - strength).toFixed(2)})`
        return `linear-gradient(${tint}, ${tint}), ${cssUrl(scaledImage(path, 1920, 1200))}`
    })
const pictures = Object.entries(SURFACES).flatMap(([surface, widgets]) =>
    Object.entries(widgets).map(([selector, tint]) => ({ selector, layers: pictureLayers(surface as Surface, tint) })),
)

export function pictureCss() {
    // Without no-repeat, GTK leaves a strip as wide as the padding empty.
    const place = "background-size: 100% 100%, cover; background-position: center; background-repeat: no-repeat;"
    return pictures
        .filter(({ layers }) => layers.peek())
        .map(({ selector, layers }) => `${selector} { background-image: ${layers.peek()}; ${place} }`)
        .join("\n")
}
