// Types of the saved options.
import { ColorOverrides } from "../lib/color"

export type ThemeValues = {
    mode: "dark" | "light"
    scheme: string
    source: "wallpaper" | "color"
    seed: string
    overrides: ColorOverrides
    roundness: number
    barOpacity: number
    panelOpacity: number
    font: string
    fontScale: number
}

export type SleepKind = "suspend" | "suspend-then-hibernate" | "hybrid-sleep" | "hibernate"
/** "system" leaves it to systemd */
export type ButtonAction = "system" | "menu" | "sleep" | "lock" | "screen-off" | "poweroff" | "none"

export type Repeat = "" | "daily" | "weekly" | "monthly"
export type Task = {
    id?: string
    text: string
    done: boolean
    /** YYYY-MM-DD */
    date?: string
    /** HH:MM */
    time?: string
    repeat?: Repeat
    /** date and time it already reminded of */
    reminded?: string
    /** unix seconds */
    snoozedUntil?: number
}

/** Value of every option that belongs to a look, by its name in settings.json */
export type Look = Record<string, unknown>
/** `values` is what older versions saved */
export type SavedTheme = { name: string; look?: Look; values?: Partial<ThemeValues> }

/** Parts of the shell with a background, see surfaces.ts. "all" is what windows use without their own. */
export type Surface =
    | "all" | "sidebar" | "overview" | "media" | "ai" | "settings" | "wallpaper" | "shortcuts" | "notifications" | "osd"
    | "session" | "question" | "answer" | "prompt"
    | BarEdge | "items"
    | "wifi" | "bluetooth" | "toggles" | "sliders" | "player" | "performance" | "tabs"
export type SurfaceLook = {
    /** "" = from the theme, also for the other colors */
    color?: string
    /** makes it a gradient */
    color2?: string
    direction?: "down" | "right" | "diagonal"
    opacity?: number
    /** a path, or "wallpaper" */
    image?: string
    /** how much of the picture shows through the color */
    strength?: number
    /** 0 to 5 */
    blur?: number
    fit?: "cover" | "contain" | "tile"
    text?: string
    radius?: number
    border?: number
    borderColor?: string
    padding?: number
    shadow?: boolean
}

export type BatterySet = "health" | "theme"
/** Colors that were picked, the others are the usual ones */
export type BatteryColors = {
    good?: string
    mid?: string
    low?: string
    charging?: string
    /** makes it a gradient */
    second?: string
    /** what is used up already */
    empty?: string
    /** the end of the charge, can also be "none" */
    head?: string
}

export type ScreenPosition = "top-left" | "top" | "top-right" | "bottom-left" | "bottom" | "bottom-right"

export type WallpaperFit = "fill" | "fit" | "center"

export type WorkspaceStyle = "preview" | "numbers" | "dots"
/** Per-workspace settings; anything unset follows the general ones. */
export type WorkspaceLook = {
    label?: string
    /** unset = none, also for magic workspaces */
    icon?: string
    look?: WorkspaceStyle | "default"
    color?: string
}
/** Shortcuts to open it, and to move the focused window there */
export type WorkspaceKeys = { key?: string; moveKey?: string }
export type SpecialWorkspace = WorkspaceLook & WorkspaceKeys & { name: string; label: string }

/** "config" leaves it to hyprland.lua */
export type WorkspaceAnimation = "config" | "slide" | "slidevert" | "glide" | "fade" | "none"
export type WindowAnimation = "config" | "pop" | "slide" | "unfold" | "none"

export type BarEdge = "top" | "bottom"
export type BarStyle = "full" | "floating" | "islands"
export type EdgeValues = {
    style: BarStyle
    height: number
    opacity: number
    padding: number
    sidePadding: number
    spacing: number
    gap: number
}
