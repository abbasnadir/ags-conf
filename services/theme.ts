import { Gtk, Gdk } from "ags/gtk4"
import GdkPixbuf from "gi://GdkPixbuf"
import { createComputed, createState } from "gnim"
import { execAsync } from "ags/process"
import { BarEdge, Surface, edgeOptions, settings } from "../lib/settings"
import { cssUrl, isPicture, scaledImage } from "../lib/image"
import { applyOverrides, ColorOverrides, hexToHsl, hslToHex, parseHex, refine } from "../lib/color"
import { currentTool } from "../lib/tools"
import { CACHE_DIR, HOME, debounce, ensureDir, exists, readText, writeText, sh } from "../lib/util"
import { setConfig } from "../lib/hypr"

type MatugenColor = Record<"dark" | "light" | "default", { color: string }>
type MatugenOutput = { colors: Record<string, MatugenColor> }

const PALETTE_JSON = `${CACHE_DIR}/palette.json`
const HYPR_COLORS = `${HOME}/.config/hypr/ags/colors.lua`
const KITTY_COLORS = `${HOME}/.config/kitty/ags-colors.conf`

const [palette, setPalette] = createState<Record<string, string>>({})
const [generating, setGenerating] = createState(false)
export { palette, generating }

let provider: Gtk.CssProvider | null = null
let data: MatugenOutput | null = null

/** Reads matugen's output. Before version 4 it was sorted differently. Null when something is missing. */
function parsePalette(text: string | null): MatugenOutput | null {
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
data = parsePalette(readText(PALETTE_JSON))

const hex = (c: string) => c.replace("#", "")

// GTK's CSS variables don't resolve reliably across layer-shell windows (and never inside
// gradients), so the stylesheet is compiled with var(--name) placeholders and the palette
// is substituted as plain hex colors whenever it changes.
let baseCss = ""
let defaults: Record<string, string> = {}

function parseDefaults(css: string) {
    const out: Record<string, string> = {}
    const root = css.match(/:root\s*\{([^}]*)\}/)?.[1] ?? ""
    for (const [, k, v] of root.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) out[k] = v.trim()
    return out
}

const EDGES: BarEdge[] = ["top", "bottom"]
const bars = { top: edgeOptions("top"), bottom: edgeOptions("bottom") }

/** Colors picked for single bar items. Their widgets are named "item-<id>". */
function itemCss() {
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
function aiCss() {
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

function pictureCss() {
    return (Object.keys(SURFACES) as Surface[])
        .filter((s) => pictures[s].peek())
        .map((s) => `${SURFACES[s]} { background-image: ${pictures[s].peek()}; background-size: 100% 100%, cover; background-position: center; }`)
        .join("\n")
}

/** Non-color design tokens from the settings. */
function styleVars() {
    const t = settings.theme
    const round = t.roundness.peek()
    const vars: Record<string, string> = {
        // Below the default, pills turn into rounded rectangles.
        "r-full": round >= 1 ? "999px" : `${Math.round(20 * round)}px`,
        "panel-alpha": String(t.panelOpacity.peek()),
    }
    for (const edge of EDGES) {
        vars[`bar-alpha-${edge}`] = String(bars[edge].opacity.peek())
        const group = bars[edge].height.peek() - 2 * bars[edge].padding.peek()
        vars[`bar-group-${edge}`] = `${group}px`
        vars[`bar-button-${edge}`] = `${Math.min(34, group)}px`
        vars[`bar-side-${edge}`] = `${bars[edge].sidePadding.peek()}px`
    }
    for (const r of ["r-xl", "r-lg", "r-md", "r-sm", "r-xs"]) {
        vars[r] = `${Math.round(parseFloat(defaults[r]) * round)}px`
    }
    const font = t.font.peek().replace(/["\\;{}]/g, "").trim()
    if (font) vars.font = `"${font}", ${defaults.font}`
    return vars
}

const [cssVars, setCssVars] = createState<Record<string, string>>({})
/** Current value of every variable in the stylesheet */
export { cssVars }

/** Fills in var(--name), also with variables that `css` defines itself. */
export function fillVars(css: string, onUnknown: (name: string) => void) {
    const own: Record<string, string> = {}
    for (const [, k, v] of css.matchAll(/--([\w-]+)\s*:\s*([^;}]+)/g)) own[k] = v.trim()
    const all = { ...cssVars.peek(), ...own }
    return css.replace(/var\(--([\w-]+)\)/g, (m, k: string) => {
        if (!(k in all)) onUnknown(k)
        return all[k] ?? m
    })
}

let currentCss = ""

function applyCss(colors: Record<string, string>) {
    const vars: Record<string, string> = { ...defaults, ...styleVars() }
    for (const [k, v] of Object.entries(colors)) vars[k.replace(/_/g, "-")] = v
    const scale = settings.theme.fontScale.peek()
    let css = baseCss.replace(/var\(--([\w-]+)\)/g, (m, k: string) => vars[k] ?? m)
    if (scale !== 1) {
        css = css.replace(/font-size:\s*([\d.]+)px/g, (_, px) => `font-size: ${(Number(px) * scale).toFixed(1)}px`)
    }
    const aiScale = settings.ai.look.fontScale.peek()
    if (aiScale !== 1) {
        css = css.replace(/([^{}]*\.ai-[^{}]*\{)([^{}]*)/g, (_, selector, rules: string) =>
            selector + rules.replace(/font-size:\s*([\d.]+)px/g, (_m, px) => `font-size: ${(Number(px) * aiScale).toFixed(1)}px`),
        )
        css += `\n.ai-panel label:not(.icon), .ai-panel textview { font-size: ${aiScale}em; }\n`
    }
    css += `\n${itemCss()}\n${aiCss()}\n${pictureCss()}\n`
    if (css === currentCss) return
    currentCss = css

    const display = Gdk.Display.get_default()!
    const next = new Gtk.CssProvider()
    next.connect("parsing-error", (_, section, e) => {
        const loc = section.get_start_location()
        console.error(`style ${loc.lines + 1}:${loc.line_chars}:`, e.message)
    })
    next.load_from_string(css)
    Gtk.StyleContext.add_provider_for_display(display, next, Gtk.STYLE_PROVIDER_PRIORITY_USER)
    if (provider) Gtk.StyleContext.remove_provider_for_display(display, provider)
    provider = next
    setCssVars(vars)
}

function hyprTable(c: Record<string, string>) {
    return (
        `general = { col = { active_border = { colors = { "rgba(${hex(c.primary)}ee)", "rgba(${hex(c.tertiary)}ee)" }, angle = 45 }, ` +
        `inactive_border = "rgba(${hex(c.outline_variant)}aa)" } }, ` +
        `decoration = { shadow = { color = "rgba(${hex(c.shadow)}aa)" } }`
    )
}

// Debounced, because dragging a color slider applies many palettes in a row.
const writeAppColors = debounce(400, (c: Record<string, string>) => {
    if (!settings.theme.applyToApps.peek()) return

    ensureDir(`${HOME}/.config/hypr/ags`)
    writeText(HYPR_COLORS, `-- Generated by ags-shell. Do not edit.\nhl.config({ ${hyprTable(c)} })\n`)
    setConfig(hyprTable(c))

    if (exists(`${HOME}/.config/kitty`)) {
        const kitty = [
            `# Generated by ags-shell. Add "include ags-colors.conf" to kitty.conf to use it.`,
            `foreground ${c.on_surface}`,
            `background ${c.surface}`,
            `selection_foreground ${c.on_primary}`,
            `selection_background ${c.primary}`,
            `cursor ${c.primary}`,
            `url_color ${c.tertiary}`,
            `active_border_color ${c.primary}`,
            `inactive_border_color ${c.outline_variant}`,
            `active_tab_foreground ${c.on_primary}`,
            `active_tab_background ${c.primary}`,
            `inactive_tab_foreground ${c.on_surface_variant}`,
            `inactive_tab_background ${c.surface_container}`,
        ]
        writeText(KITTY_COLORS, kitty.join("\n") + "\n")
        sh(["pkill", "-USR1", "-x", "kitty"])
    }
})

/** Parts without colors of their own follow the system otherwise, and are unreadable when that differs. */
function setGtkMode(dark: boolean) {
    const gtk = Gtk.Settings.get_default()
    if (!gtk) return
    if (gtk.gtkApplicationPreferDarkTheme !== dark) gtk.gtkApplicationPreferDarkTheme = dark
    // replaces the older setting since GTK 4.20
    if (Gtk.InterfaceColorScheme && "gtkInterfaceColorScheme" in gtk) {
        const scheme = dark ? Gtk.InterfaceColorScheme.DARK : Gtk.InterfaceColorScheme.LIGHT
        if (gtk.gtkInterfaceColorScheme !== scheme) gtk.gtkInterfaceColorScheme = scheme
    }
}

function apply() {
    const mode = settings.theme.mode.peek()
    let colors: Record<string, string> = {}
    if (data) {
        for (const [name, value] of Object.entries(data.colors)) {
            colors[name] = value[mode]?.color ?? value.default.color
        }
        colors = refine(colors, mode === "dark")
    } else {
        for (const [name, value] of Object.entries(defaults)) {
            if (value.startsWith("#")) colors[name.replace(/-/g, "_")] = value
        }
    }
    colors = applyOverrides(colors, settings.theme.overrides.peek(), mode === "dark")
    // by its real color, a custom one can be dark in light mode too
    setGtkMode(colors.surface ? hexToHsl(colors.surface).l < 0.5 : mode === "dark")
    setPalette(colors)
    applyCss(colors)
    if (data) writeAppColors(colors)
}

/** Re-apply the style after a setting changed, without generating a new palette. */
export const refreshStyle = debounce(30, apply)

/** The wallpaper's average color, ignoring grey areas as much as possible. */
function averageColor(path: string): string {
    try {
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
function simplePalette(seed: string): MatugenOutput {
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

/** Versions before 4 don't know the option for the source color. */
let oldMatugen = false

async function runMatugen(source: string[]): Promise<MatugenOutput | null> {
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

let run = 0

/** Generate the palette from the wallpaper or the custom base color, and apply it. */
export async function regenerate() {
    const wallpaper = settings.wallpaper.current.peek()
    const fromColor = settings.theme.source.peek() === "color"
    if (!fromColor && !exists(wallpaper)) return apply()
    const id = ++run
    const seed = settings.theme.seed.peek()
    let result: MatugenOutput | null = null
    if (currentTool("palette")?.id !== "builtin") {
        setGenerating(true)
        result = await runMatugen(fromColor ? ["color", "hex", seed] : ["image", wallpaper])
        if (id !== run) return
        setGenerating(false)
    }
    data = result ?? simplePalette(fromColor ? seed : averageColor(wallpaper))
    ensureDir(CACHE_DIR)
    writeText(PALETTE_JSON, JSON.stringify(data))
    apply()
}

const queueRegenerate = debounce(120, regenerate)

export function setSeed(color: string) {
    settings.theme.source.set("color")
    settings.theme.seed.set(color)
    queueRegenerate()
}

export function setOverrides(overrides: ColorOverrides) {
    settings.theme.overrides.set(overrides)
    refreshStyle()
}

export function setMode(mode: "dark" | "light") {
    settings.theme.mode.set(mode)
    sh([
        "gsettings",
        "set",
        "org.gnome.desktop.interface",
        "color-scheme",
        mode === "dark" ? "prefer-dark" : "prefer-light",
    ])
    apply()
}

export function toggleMode() {
    setMode(settings.theme.mode.peek() === "dark" ? "light" : "dark")
}

/** Takes the compiled stylesheet (with var(--name) color placeholders) and applies it. */
export function initTheme(css: string) {
    baseCss = css
    defaults = parseDefaults(css)
    for (const o of [
        settings.theme.roundness,
        settings.theme.barOpacity,
        settings.theme.panelOpacity,
        settings.theme.font,
        settings.theme.fontScale,
        settings.bar.height,
        settings.bar.padding,
        settings.bar.sidePadding,
        settings.bar.perEdge,
        settings.bar.items,
        settings.theme.pictures,
        settings.wallpaper.current,
        ...Object.values(settings.ai.look),
    ]) {
        o.get.subscribe(refreshStyle)
    }
    apply()
    if (!data) regenerate()
}
