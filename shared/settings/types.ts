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

/** Parts of the shell that can have a picture as background */
export type Surface = BarEdge | "sidebar" | "overview" | "media" | "ai" | "settings" | SidebarSurface
export type SidebarSurface = "wifi" | "bluetooth" | "toggles" | "sliders" | "player" | "performance" | "tabs"

export type WorkspaceStyle = "preview" | "numbers" | "dots"
/** Per-workspace settings; anything unset follows the general ones. */
export type WorkspaceLook = {
    label?: string
    /** unset = none, also for magic workspaces */
    icon?: string
    look?: WorkspaceStyle | "default"
    color?: string
    /** always in the bar, even when empty. Unset follows bar.showEmpty, see isPinned() */
    pinned?: boolean
    /** shortcut to open it / to move the focused window there */
    key?: string
    moveKey?: string
}
export type SpecialWorkspace = WorkspaceLook & { name: string; label: string }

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
