// Puts palette, stylesheet and settings together and applies them.
import { Gtk, Gdk } from "ags/gtk4"
import { createComputed } from "gnim"
import { IS_LOGIN } from "../../lib/files/allowed"
import { applyOverrides, ColorOverrides, ColorRole, contrast, hexToHsl, refine } from "../../lib/color"
import { currentTool } from "../../lib/tools"
import { CACHE_DIR, clamp, debounce, ensureDir, exists, readText, sh, writeText } from "../../lib/util"
import { settings } from "../../settings/options"
import { setGtkMode, setGtkTextSize, writeAppColors } from "./app-colors"
import { addedFonts, USUAL_WEIGHT } from "./fonts/fonts"
import { hasStyle } from "./themes/active-theme"
import { decorCss } from "./decor"
import { itemCss } from "./css/item-css"
import { lockCss } from "./css/lock-css"
import {
    averageColor,
    MatugenOutput,
    parsePalette,
    runMatugen,
    setGenerating,
    setPalette,
    simplePalette,
} from "./palette"
import { colorsFor } from "./themes/ready-themes"
import { baseCss, defaults, loadStylesheet, setCssVars, styleVars } from "./css/stylesheet"
import { cornerCss, surfaceCss } from "./css/surface-css"

const PALETTE_JSON = `${CACHE_DIR}/palette.json`

/** Loaded one after another. The style of a theme lies between them, see custom-css.ts. */
export const OPTIONS_PRIORITY = Gtk.STYLE_PROVIDER_PRIORITY_USER + 2
const providers: Record<number, { provider: Gtk.CssProvider; css: string }> = {}

const saved = readText(PALETTE_JSON)
let data = parsePalette(saved)

/** What the palette was made from. The settings can be other ones at the next start, e.g. after they were deleted. */
let madeFrom: string | undefined = data && JSON.parse(saved!).from

function source() {
    const { source, seed, scheme } = settings.theme
    return `${scheme.peek()} ${source.peek() === "color" ? seed.peek() : settings.wallpaper.current.peek()}`
}

/** Changes nothing on the screen if it's the same as before */
function loadCss(css: string, priority: number) {
    const before = providers[priority]
    if ((before?.css ?? "") === css) return false
    const display = Gdk.Display.get_default()!
    const provider = new Gtk.CssProvider()
    provider.connect("parsing-error", (_, section, e) => {
        const loc = section.get_start_location()
        console.error(`style ${loc.lines + 1}:${loc.line_chars}:`, e.message)
    })
    provider.load_from_string(css)
    Gtk.StyleContext.add_provider_for_display(display, provider, priority)
    if (before) Gtk.StyleContext.remove_provider_for_display(display, before.provider)
    providers[priority] = { provider, css }
    return true
}

function applyCss(colors: Record<string, string>) {
    const vars: Record<string, string> = { ...defaults, ...styleVars() }
    for (const [k, v] of Object.entries(colors)) vars[k.replace(/_/g, "-")] = v
    const scale = settings.theme.fontScale.peek()
    setGtkTextSize(scale)
    let css = baseCss.replace(/var\(--([\w-]+)\)/g, (m, k: string) => vars[k] ?? m)
    if (scale !== 1) {
        css = css.replace(/font-size:\s*([\d.]+)px/g, (_, px) => `font-size: ${(Number(px) * scale).toFixed(1)}px`)
    }
    const weight = Number(settings.theme.fontWeight.peek()) || USUAL_WEIGHT
    const change = weight - USUAL_WEIGHT
    if (change) {
        css = css.replace(/font-weight:\s*(\d+)/g, (_, w) => `font-weight: ${clamp(Number(w) + change, 100, 900)}`)
        css += `\nwindow, popover, tooltip { font-weight: ${clamp(400 + change, 100, 900)}; }\n`
        // GTK makes these bold itself.
        css += `button { font-weight: ${clamp(700 + change, 100, 900)}; }\n`
    }
    if (settings.theme.fontItalic.peek()) css += "\nwindow, popover, tooltip { font-style: italic; }\n.icon { font-style: normal; }\n"
    const aiScale = settings.ai.look.fontScale.peek()
    if (aiScale !== 1) {
        css = css.replace(/([^{}]*\.ai-[^{}]*\{)([^{}]*)/g, (_, selector, rules: string) =>
            selector + rules.replace(/font-size:\s*([\d.]+)px/g, (_m, px) => `font-size: ${(Number(px) * aiScale).toFixed(1)}px`),
        )
        css += `\n.ai-panel label:not(.icon), .ai-panel textview { font-size: ${aiScale}em; }\n`
    }
    css += `\n${cornerCss()}\n`
    // What somebody picked in Customize also wins over the style of a theme.
    const picked = `\n${surfaceCss()}\n${itemCss()}\n${lockCss()}\n${decorCss()}\n`
    const isStyled = hasStyle.peek()
    const changed = [loadCss(isStyled ? css : css + picked, Gtk.STYLE_PROVIDER_PRIORITY_USER), loadCss(isStyled ? picked : "", OPTIONS_PRIORITY)]
    if (changed.includes(true)) setCssVars(vars)
}

/** The whole stylesheet of the shell, with its colors and sizes filled in */
export const shellCss = () => providers[Gtk.STYLE_PROVIDER_PRIORITY_USER]?.css ?? ""
/** What was picked in Customize, while the theme has a style of its own. Otherwise it's in shellCss(). */
export const optionsCss = () => providers[OPTIONS_PRIORITY]?.css ?? ""

/** The hand-picked colors that are in use, which depends on the mode */
export const shownOverrides = createComputed(() => colorsFor(settings.theme.overrides(), settings.theme.mode()))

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
    colors = applyOverrides(colors, shownOverrides.peek(), mode === "dark")
    // by its real color, a custom one can be dark in light mode too
    setGtkMode(colors.surface ? hexToHsl(colors.surface).l < 0.5 : mode === "dark")
    setPalette(colors)
    applyCss(colors)
    if (data) writeAppColors(colors)
}

/** Re-apply the style after a setting changed, without generating a new palette. */
const refreshStyle = debounce(30, apply)

let run = 0

/** Generate the palette from the wallpaper or the custom base color, and apply it. */
export async function regenerate() {
    const wallpaper = settings.wallpaper.current.peek()
    const fromColor = settings.theme.source.peek() === "color"
    if (!fromColor && !exists(wallpaper)) return apply()
    const id = ++run
    const from = (madeFrom = source())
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
    writeText(PALETTE_JSON, JSON.stringify({ ...data, from }))
    apply()
}

const queueRegenerate = debounce(120, regenerate)

/** The login screen gets a finished palette, without the wallpaper. */
const regenerateOld = debounce(200, () => {
    if (!IS_LOGIN && madeFrom !== source()) regenerate()
})

export function setSeed(color: string) {
    settings.theme.source.set("color")
    settings.theme.seed.set(color)
    queueRegenerate()
}

/** Changes one color, null goes back to the generated one. */
export function setColor(role: ColorRole, color: string | null) {
    const colors: ColorOverrides = { ...shownOverrides.peek(), [role]: color ?? undefined }
    if (!color) delete colors[role]
    if (role === "surface" && color) {
        // A text color picked for another background may be invisible on this one.
        if (colors.on_surface && contrast(colors.on_surface, color) < 4.5) delete colors.on_surface
        // First, because the colors of a theme can be other ones in dark than in light.
        const mode = hexToHsl(color).l < 0.5 ? "dark" : "light"
        if (mode !== settings.theme.mode.peek()) setMode(mode)
    }
    settings.theme.overrides.set(colors)
    refreshStyle()
}

/** Also changes to the colors and the wallpaper that the theme in use has for this mode */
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

export const toggleMode = () => setMode(settings.theme.mode.peek() === "dark" ? "light" : "dark")

/** Takes the compiled stylesheet (with var(--name) color placeholders) and applies it. */
export function initTheme(css: string) {
    loadStylesheet(css)
    for (const o of [
        settings.theme.style,
        settings.theme.roundness,
        settings.theme.barOpacity,
        settings.theme.panelOpacity,
        settings.theme.font,
        settings.theme.fontWeight,
        settings.theme.fontItalic,
        settings.theme.fontScale,
        settings.bar.height,
        settings.bar.padding,
        settings.bar.sidePadding,
        settings.bar.perEdge,
        settings.bar.items,
        settings.theme.surfaces,
        settings.theme.decor,
        settings.theme.applyToApps,
        settings.animations.speed,
        settings.wallpaper.current,
        ...Object.values(settings.ai.look),
        ...Object.values(settings.lock),
    ]) {
        o.get.subscribe(refreshStyle)
    }
    for (const state of [hasStyle, addedFonts]) state.subscribe(refreshStyle)
    const { source, seed, scheme } = settings.theme
    for (const o of [source, seed, scheme, settings.wallpaper.current]) o.get.subscribe(regenerateOld)
    apply()
    if (!data) regenerate()
    else regenerateOld()
}
