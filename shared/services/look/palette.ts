// Makes the color palette, with matugen or a simpler built-in way.
import { execAsync } from "ags/process"
import GdkPixbuf from "gi://GdkPixbuf"
import { createState } from "gnim"
import { applyOverrides, hexToHsl, hslToHex, parseHex } from "../../lib/color"
import { isPicture } from "../../lib/pictures/image"
import { currentTool } from "../../lib/tools"
import { settings } from "../../settings/options"
import { defaults } from "./css/stylesheet"

type MatugenColor = Record<"dark" | "light" | "default", { color: string }>
export type MatugenOutput = { colors: Record<string, MatugenColor> }

export const [palette, setPalette] = createState<Record<string, string>>({})
export const [generating, setGenerating] = createState(false)

/** Reads matugen's output. Before version 4 it was sorted differently. Null when something is missing. */
export function parsePalette(text: string | null): MatugenOutput | null {
    try {
        const { colors: raw } = JSON.parse(text ?? "")
        const byMode = !raw.primary
        const colors: MatugenOutput["colors"] = {}
        const pick = (name: string, mode: "dark" | "light"): string => {
            const value = byMode ? raw[mode][name] : raw[name][mode]
            return parseHex(value?.color ?? value) ?? ""
        }
        for (const name of Object.keys(byMode ? raw.dark : raw)) {
            const [dark, light] = [pick(name, "dark"), pick(name, "light")]
            if (dark && light) colors[name] = { dark: { color: dark }, light: { color: light }, default: { color: dark } }
        }
        const needed = ["primary", "tertiary", "surface", "on_surface", "surface_container", "surface_container_highest", "outline_variant", "shadow"]
        return needed.every((name) => colors[name]) ? { colors } : null
    } catch {
        return null
    }
}

/** The wallpaper's average color, ignoring grey areas as much as possible. */
export function averageColor(path: string): string {
    try {
        if (!isPicture(path)) throw new Error("not a picture that can be shown")
        const pb = GdkPixbuf.Pixbuf.new_from_file_at_scale(path, 48, 48, false)
        const px = pb.get_pixels()
        const sum = [0, 0, 0]
        let total = 0
        for (let y = 0; y < 48; y++) {
            for (let x = 0; x < 48; x++) {
                const i = y * pb.get_rowstride() + x * pb.get_n_channels()
                const [r, g, b] = [px[i], px[i + 1], px[i + 2]]
                const weight = (Math.max(r, g, b) - Math.min(r, g, b)) ** 2 + 1
                total += weight
                sum[0] += r * weight
                sum[1] += g * weight
                sum[2] += b * weight
            }
        }
        return "#" + sum.map((c) => Math.round(c / total).toString(16).padStart(2, "0")).join("")
    } catch (e) {
        console.error(`averageColor(${path}):`, e)
        return "#8ab4f8"
    }
}

/** Used when matugen isn't installed: a few related tones of one color. */
export function simplePalette(seed: string): MatugenOutput {
    const { h, s } = hexToHsl(seed)
    const tone = (hue: number, sat: number, l: number) => hslToHex({ h: (h + hue) % 360, s: Math.min(s, sat), l })
    const make = (dark: boolean) => {
        const base: Record<string, string> = {}
        for (const [name, value] of Object.entries(defaults)) {
            if (value.startsWith("#")) base[name.replace(/-/g, "_")] = value
        }
        const accent = dark ? 0.78 : 0.38
        return applyOverrides(
            base,
            {
                primary: tone(0, 0.75, accent),
                secondary: tone(0, 0.25, accent),
                tertiary: tone(60, 0.5, accent),
                surface: tone(0, dark ? 0.15 : 0.4, dark ? 0.08 : 0.97),
                on_surface: tone(0, 0.15, dark ? 0.9 : 0.1),
            },
            dark,
        )
    }
    const [dark, light] = [make(true), make(false)]
    const colors: MatugenOutput["colors"] = {}
    for (const k of Object.keys(dark)) {
        colors[k] = { dark: { color: dark[k] }, light: { color: light[k] }, default: { color: dark[k] } }
    }
    return { colors }
}

/** Styles of palettes that matugen can make */
export const SCHEMES = [
    { id: "scheme-tonal-spot", label: "Soft" },
    { id: "scheme-vibrant", label: "Vivid" },
    { id: "scheme-expressive", label: "Mixed" },
    { id: "scheme-monochrome", label: "Grey" },
]

/** Versions before 4 don't know the option for the source color. */
let oldMatugen = false

export async function runMatugen(source: string[]): Promise<MatugenOutput | null> {
    const args = ["--dry-run", "-q", "-j", "hex", "-t", settings.theme.scheme.peek()]
    for (const old of oldMatugen ? [true] : [false, true]) {
        try {
            const index = old || source[0] !== "image" ? [] : ["--source-color-index", "0"]
            const palette = parsePalette(await execAsync(["matugen", ...source, ...index, ...args]))
            if (palette) {
                oldMatugen = old
                return palette
            }
        } catch (e) {
            console.error("matugen failed:", e)
        }
    }
    return null
}

/** The color that the palette of a wallpaper is made of. With it, the palette stays the same without the wallpaper. */
export async function sourceColor(wallpaper: string) {
    const colors = currentTool("palette")?.id === "builtin" ? undefined : (await runMatugen(["image", wallpaper]))?.colors
    return (colors?.source_color ?? colors?.primary)?.default.color ?? averageColor(wallpaper)
}
