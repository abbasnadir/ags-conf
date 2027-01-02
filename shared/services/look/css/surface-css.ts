// Turns the background options of shared/settings/surfaces.ts into styles.
import { contrast, parseHex } from "../../../lib/color"
import { blurredImage, cssUrl, isPicture, scaledImage } from "../../../lib/pictures/image"
import { settings } from "../../../settings/options"
import { changedKeys, SURFACES, surfaceInfo, surfaceOptions } from "../../../settings/surfaces"
import { BarEdge, Surface, SurfaceLook } from "../../../settings/types"
import { hasStyle } from "../themes/active-theme"
import { palette } from "../palette"

type Layer = { image: string; size?: string; repeat?: string }

const DIRECTIONS = { down: "to bottom", right: "to right", diagonal: "to bottom right" }
const SIZES = { cover: "cover", contain: "contain", tile: "auto" }

const alpha = (color: string, opacity: number) => `alpha(${color}, ${opacity.toFixed(2)})`

/** Color and layers of a background, the upper ones first. `role` is its usual color in the palette. */
export function background(id: Surface, role: string, active = false): { color: string; layers: Layer[] } {
    const options = surfaceOptions(id)
    // Parts that are switched on keep the color that says so.
    const own = (key: "color" | "color2") => (active ? null : parseHex(options[key]()))
    const color = own("color") ?? palette()[role]
    if (!color) return { color: "transparent", layers: [] }
    const color2 = own("color2")
    const opacity = active ? 1 : options.opacity()
    const image = options.image()
    const gradient = (from: string, to: string) => ({ image: `linear-gradient(${DIRECTIONS[options.direction()]}, ${from}, ${to})` })
    const path = image === "wallpaper" ? settings.wallpaper.current() : image
    if (!isPicture(path)) {
        if (!color2) return { color: alpha(color, opacity), layers: [] }
        return { color: "transparent", layers: [gradient(alpha(color, opacity), alpha(color2, opacity))] }
    }

    // The usual color covers a part of the picture, so that text stays readable.
    const cover = (1 - options.strength()) * opacity
    const url = cssUrl(options.blur() ? blurredImage(path, options.blur()) : scaledImage(path, 1920, 1200))
    const fit = options.fit()
    return {
        color: fit === "contain" ? alpha(color, opacity) : "transparent",
        layers: [
            gradient(alpha(color, cover), alpha(color2 ?? color, cover)),
            {
                image: opacity < 1 ? `cross-fade(${Math.round(opacity * 100)}% ${url})` : url,
                size: SIZES[fit],
                repeat: fit === "tile" ? "repeat" : "no-repeat",
            },
        ],
    }
}

export function layersCss(layers: Layer[]) {
    const list = (get: (l: Layer) => string) => layers.map(get).join(", ")
    // Without no-repeat, GTK leaves a strip as wide as the padding empty.
    return (
        `background-image: ${list((l) => l.image)}; background-size: ${list((l) => l.size ?? "100% 100%")}; ` +
        `background-position: center; background-repeat: ${list((l) => l.repeat ?? "no-repeat")};`
    )
}

/** The picked color for text, or one that stays readable when the background has another color. */
function textColor(id: Surface): string | null {
    const { text, color, image } = surfaceOptions(id)
    const role = Object.values(surfaceInfo(id).widgets)[0]
    const [picked, behind, usual] = [parseHex(text()), parseHex(color()), palette()[`on_${role}`] ?? palette().on_surface]
    if (picked || !behind || !usual || image()) return picked
    if (contrast(usual, behind) >= 4.5) return null
    return contrast("#ffffff", behind) > contrast("#101010", behind) ? "#ffffff" : "#101010"
}

/** Small text has a color of its own. Cards in the sidebar have a background of their own, so they keep it. */
const SMALL_TEXT = [".hint", ".list-subtitle", ".row-value", ".settings-tab:not(.active)", ".settings-section-title", ".ai-msg-name", ".ai-msg-header .icon", ".ai-placeholder"]

const BACKGROUND: (keyof SurfaceLook)[] = ["color", "color2", "opacity", "image"]

function rulesOf(id: Surface): string[] {
    const changed = changedKeys(id)
    if (!changed.size) return []
    const { widgets, window } = surfaceInfo(id)
    const options = surfaceOptions(id)
    const shape: string[] = []
    if (changed.has("radius")) shape.push(`border-radius: ${options.radius()}px;`)
    if (changed.has("border") || changed.has("borderColor")) {
        const color = parseHex(options.borderColor()) ?? alpha(palette().outline_variant ?? "grey", 0.6)
        // Inside, where it takes no room, unless the part already has a border.
        shape.push(window ? `border: ${options.border()}px solid ${color};` : `box-shadow: inset 0 0 0 ${options.border()}px ${color};`)
    }
    if (!options.shadow()) shape.push("box-shadow: none;")

    const rules: string[] = []
    for (const [selector, role] of Object.entries(widgets)) {
        const active = selector.endsWith(".active")
        const body = [...shape]
        if (changed.has("padding") && selector.endsWith(".popup-surface")) body.push(`padding: ${options.padding()}px;`)
        if (BACKGROUND.some((key) => changed.has(key))) {
            const { color, layers } = background(id, role, active)
            // A picked color takes the place of the picture that a theme has there.
            const none = hasStyle.peek() && changed.has("color") ? "background-image: none;" : ""
            body.push(`background-color: ${color};`, layers.length ? layersCss(layers) : none)
        }
        const text = active ? null : textColor(id)
        if (text) {
            body.push(`color: ${text};`)
            if (id !== "sidebar") rules.push(`${SMALL_TEXT.map((c) => `${selector} ${c}`).join(", ")} { color: ${alpha(text, 0.85)}; }`)
        }
        if (body.some(Boolean)) rules.unshift(`${selector} { ${body.join(" ")} }`)
    }
    return rules
}

/** The rounded screen corners continue the bar, so they need the color it has there. */
function cornerRules(edge: BarEdge): string[] {
    const { color, color2, direction, opacity } = surfaceOptions(edge)
    const from = parseHex(color()) ?? palette().surface
    if (!from) return []
    const to = parseHex(color2()) ?? from
    return ["left", "right"].map((side) => {
        const down = edge === "top" ? 1 : 0
        const right = side === "right" ? 1 : 0
        const at = { down, right, diagonal: (down + right) / 2 }[direction()]
        return `.corner-bar.${edge}.${side} { color: ${alpha(`mix(${from}, ${to}, ${at})`, opacity())}; }`
    })
}

export const cornerCss = () => [...cornerRules("top"), ...cornerRules("bottom")].join("\n")
export const surfaceCss = () => SURFACES.flatMap((s) => rulesOf(s.id)).join("\n")
