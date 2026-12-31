// Ready-made themes. Each has a dark and a light version, and the mode decides which one is used.
import { ColorOverrides, ColorRole, hexToHsl, invertOverrides } from "../../lib/color"
import { THEME_STYLES, THEME_WALLPAPERS } from "../../lib/pictures"

type Mode = "dark" | "light"
export type ThemeVersion = { colors: Required<Omit<ColorOverrides, "container" | "highlight">>; wallpaper: string }
/** `style` is a folder in assets/themes with more than colors: a style and its pictures. */
export type ReadyTheme = { name: string; style?: (typeof THEME_STYLES)[number] } & Record<Mode, ThemeVersion>

function version(wallpaper: string, primary: string, secondary: string, tertiary: string, surface: string, on_surface: string): ThemeVersion {
    return { colors: { primary, secondary, tertiary, surface, on_surface }, wallpaper: `${THEME_WALLPAPERS}/${wallpaper}.jpg` }
}

/** Wallpaper, accent, selected, second accent, background, text */
export const READY_THEMES: ReadyTheme[] = [
    {
        name: "Forest",
        style: "forest",
        dark: version("forest", "#a3c585", "#6f8a5c", "#8fb5a4", "#0f1a12", "#dfe6d6"),
        light: version("forest-light", "#4c6242", "#7f9070", "#3d6a66", "#f1f3ea", "#29302a"),
    },
    {
        name: "Panda",
        style: "panda",
        dark: version("panda", "#aed67c", "#7f9f5c", "#f0a8b4", "#27402f", "#f3f7ec"),
        light: version("panda-light", "#4b7528", "#7c9a58", "#c4526e", "#fbfcf5", "#20251d"),
    },
    {
        name: "Midnight",
        dark: version("midnight", "#8fb0ff", "#8b93c9", "#c3a6f5", "#0f1220", "#e3e6f5"),
        light: version("midnight-light", "#3a5fcd", "#6f78b0", "#7d55c7", "#f2f4fb", "#2a2f45"),
    },
    {
        name: "Catppuccin",
        dark: version("catppuccin", "#cba6f7", "#89b4fa", "#f5c2e7", "#1e1e2e", "#cdd6f4"),
        light: version("latte", "#7a3fe0", "#9a6bea", "#c2479f", "#eff1f5", "#3e4159"),
    },
    {
        name: "Tokyo Night",
        dark: version("tokyo-night", "#7aa2f7", "#bb9af7", "#ff9e9e", "#1a1b26", "#c0caf5"),
        light: version("tokyo-night-light", "#2a62c4", "#7847bd", "#b03a62", "#e9eaf0", "#343b58"),
    },
    {
        name: "Nord",
        dark: version("nord", "#88c0d0", "#81a1c1", "#b48ead", "#2e3440", "#eceff4"),
        light: version("nord-light", "#3f6795", "#5e81ac", "#8a5783", "#eceff4", "#2e3440"),
    },
    {
        name: "Gruvbox",
        dark: version("gruvbox", "#fabd2f", "#d79921", "#fe8019", "#282828", "#ebdbb2"),
        light: version("gruvbox-light", "#8f5a06", "#b57614", "#af3a03", "#fbf1c7", "#3c3836"),
    },
    {
        name: "Everforest",
        dark: version("everforest", "#a7c080", "#83c092", "#dbbc7f", "#2d353b", "#d3c6aa"),
        light: version("everforest-light", "#5a6e00", "#35806a", "#8f6200", "#fdf6e3", "#4a565d"),
    },
    {
        name: "Rosé Pine",
        dark: version("rose-pine", "#ebbcba", "#c4a7e7", "#f6c177", "#191724", "#e0def4"),
        light: version("rose-dawn", "#a8485f", "#cf7d8b", "#b8651b", "#faf4ed", "#4a4467"),
    },
    {
        name: "Kanagawa",
        dark: version("kanagawa", "#7e9cd8", "#957fb8", "#ffa066", "#1f1f28", "#dcd7ba"),
        light: version("kanagawa-light", "#43609a", "#766b90", "#a34b0a", "#f4efcf", "#43436c"),
    },
    {
        name: "Black and white",
        dark: version("oled", "#8ab4f8", "#7d8fb3", "#9ad0c2", "#000000", "#ececf1"),
        light: version("oled-light", "#1f62c8", "#5a6b8f", "#1f7a68", "#ffffff", "#1a1a1f"),
    },
]

export const sameColors = (a: ColorOverrides, b: ColorOverrides) =>
    Object.keys({ ...a, ...b }).every((k) => a[k as ColorRole] === b[k as ColorRole])

/** The ready-made theme these colors belong to, in either mode. */
export const readyTheme = (colors: ColorOverrides) =>
    READY_THEMES.find((t) => sameColors(t.dark.colors, colors) || sameColors(t.light.colors, colors))

/** Hand-picked colors as they are used in a mode. Colors made for the other one are swapped or adapted. */
export function colorsFor(colors: ColorOverrides, mode: Mode): ColorOverrides {
    if (!colors.surface) return colors
    const made: Mode = hexToHsl(colors.surface).l < 0.5 ? "dark" : "light"
    if (made === mode) return colors
    return readyTheme(colors)?.[mode].colors ?? invertOverrides(colors, mode === "dark")
}
