import { Accessor, createComputed, createState } from "gnim"
import type { ColorOverrides } from "./color"
import GLib from "gi://GLib"
import { notify } from "../services/notifications"
import { CONFIG_DIR, HOME, privateDir, readText, writeText, debounce } from "./util"

const FILE = `${CONFIG_DIR}/settings.json`

/** How it was when the shell started, in case the file gets damaged */
const BACKUP = `${FILE}.bak`

function parseSettings(text: string | null): Record<string, unknown> | null {
    try {
        const data = JSON.parse(text ?? "")
        return data && typeof data === "object" && !Array.isArray(data) ? data : null
    } catch {
        return null
    }
}

privateDir(CONFIG_DIR)
let atStart = readText(FILE)
let stored = parseSettings(atStart)
if (!stored) {
    if (atStart) {
        console.error("settings.json is damaged, kept as settings.json.broken")
        GLib.rename(FILE, `${FILE}.broken`)
    }
    atStart = null
    stored = parseSettings(readText(BACKUP)) ?? {}
}

let saveFailed = false
const save = debounce(300, () => {
    if (atStart) writeText(BACKUP, atStart)
    atStart = null
    const saved = writeText(FILE, JSON.stringify(stored, null, 2))
    if (!saved && !saveFailed) notify("Settings can't be saved", "The disk may be full. The last saved settings are kept.")
    saveFailed = !saved
})

export interface Option<T> {
    (): T
    get: Accessor<T>
    set(value: T): void
    peek(): T
}

/** Every option by its name in settings.json */
export const options = new Map<string, Option<any>>()

function opt<T>(key: string, fallback: T): Option<T> {
    const initial = key in stored! ? (stored![key] as T) : fallback
    const [get, setState] = createState<T>(initial)
    const option = (() => get()) as Option<T>
    option.get = get
    option.peek = () => get.peek()
    option.set = (value: T) => {
        setState(value)
        stored![key] = value
        save()
    }
    options.set(key, option)
    return option
}

/** Wallpapers that belong to the ready-made themes */
export const THEME_WALLPAPERS = `${HOME}/.config/ags/assets/wallpapers`

type Entries = Record<string, Record<string, unknown> | undefined>

/**
 * One property of an entry in an object setting, e.g. the height of the top bar. Unset properties
 * read as `fallback`, which can be another option. Setting undefined goes back to the fallback.
 */
export function field<T>(map: Option<any>, key: string, prop: string, fallback: T | Option<T>): Option<T> {
    const base = () =>
        typeof fallback === "function" && "peek" in fallback ? (fallback as Option<T>)() : (fallback as T)
    const get = createComputed(() => ((map() as Entries)[key]?.[prop] ?? base()) as T)
    const option = (() => get()) as Option<T>
    option.get = get
    option.peek = () => get.peek()
    option.set = (value) => {
        const all = map.peek() as Entries
        map.set({ ...all, [key]: { ...all[key], [prop]: value } })
    }
    return option
}

export const BAR_SLOTS = ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"] as const
export type BarSlot = (typeof BAR_SLOTS)[number]
export type BarModule =
    | "launcher"
    | "workspaces"
    | "window"
    | "clock"
    | "media"
    | "tray"
    | "status"
    | "notifications"
    | "ai"
    | "power"
/** Modules per slot, in order. Modules that are in no slot are hidden. */
export type BarLayout = Partial<Record<BarSlot, BarModule[]>>

export const BAR_LAYOUTS: { id: string; label: string; icon: string; layout: BarLayout }[] = [
    {
        id: "two",
        label: "Two bars",
        icon: "splitscreen",
        layout: {
            "top-left": ["launcher", "media"],
            "top-center": ["clock"],
            "top-right": ["status", "notifications"],
            "bottom-center": ["workspaces"],
            "bottom-right": ["tray"],
        },
    },
    {
        id: "one",
        label: "One bar",
        icon: "toolbar",
        layout: {
            "top-left": ["launcher", "workspaces"],
            "top-center": ["clock", "media"],
            "top-right": ["tray", "status", "notifications"],
        },
    },
    {
        id: "bottom",
        label: "Bottom bar",
        icon: "bottom_navigation",
        layout: {
            "bottom-left": ["launcher", "workspaces"],
            "bottom-center": ["clock", "media"],
            "bottom-right": ["tray", "status", "notifications"],
        },
    },
    {
        id: "minimal",
        label: "Minimal",
        icon: "remove",
        layout: {
            "top-left": ["workspaces"],
            "top-center": ["clock"],
            "top-right": ["status"],
        },
    },
]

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
export type Surface = BarEdge | "sidebar" | "overview" | "media" | "ai" | "settings"

export type WorkspaceStyle = "preview" | "numbers" | "dots"
/** Per-workspace settings; anything unset follows the general ones. */
export type WorkspaceLook = {
    label?: string
    icon?: string
    look?: WorkspaceStyle | "default"
    color?: string
    /** always in the bar, even when empty */
    pinned?: boolean
    /** shortcut to open it / to move the focused window there */
    key?: string
    moveKey?: string
}
export type SpecialWorkspace = WorkspaceLook & { name: string; icon: string; label: string }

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

export const settings = {
    theme: {
        mode: opt<"dark" | "light">("theme.mode", "dark"),
        scheme: opt("theme.scheme", "scheme-tonal-spot"),
        /** what the palette is generated from */
        source: opt<ThemeValues["source"]>("theme.source", "wallpaper"),
        seed: opt("theme.seed", "#8ab4f8"),
        /** hand-picked colors that win over the generated ones */
        overrides: opt<ColorOverrides>("theme.overrides", {}),
        /** corner radius multiplier, 0 = square */
        roundness: opt("theme.roundness", 1),
        barOpacity: opt("theme.barOpacity", 0.4),
        panelOpacity: opt("theme.panelOpacity", 0.97),
        /** empty = the default font */
        font: opt("theme.font", ""),
        fontScale: opt("theme.fontScale", 1),
        saved: opt<SavedTheme[]>("theme.saved", []),
        /** ready-made themes also change the wallpaper */
        withWallpaper: opt("theme.withWallpaper", true),
        /** also writes kitty/hyprland color files */
        applyToApps: opt("theme.applyToApps", true),
        /** image: a path, or "wallpaper". strength: how much of it shows through the color */
        pictures: opt<Partial<Record<Surface, { image?: string; strength?: number }>>>("theme.pictures", {}),
    },
    /** see services/css.ts */
    css: {
        enabled: opt("css.enabled", true),
        styles: opt<{ file: string; on: boolean }[]>("css.styles", []),
    },
    wallpaper: {
        current: opt("wallpaper.current", `${THEME_WALLPAPERS}/midnight.jpg`),
        directory: opt("wallpaper.directory", `${HOME}/Pictures/Wallpaper`),
        transition: opt("wallpaper.transition", "grow"),
    },
    bar: {
        height: opt("bar.height", 46),
        /** space above and below the items */
        padding: opt("bar.padding", 3),
        /** space before the first and after the last item */
        sidePadding: opt("bar.sidePadding", 8),
        spacing: opt("bar.spacing", 6),
        /** distance to the screen edges when floating */
        gap: opt("bar.gap", 8),
        modules: opt<BarLayout>("bar.modules", BAR_LAYOUTS[0].layout),
        style: opt<BarStyle>("bar.style", "full"),
        workspaceStyle: opt<WorkspaceStyle>("bar.workspaceStyle", "preview"),
        showEmpty: opt("bar.showEmpty", false),
        minWorkspaces: opt("bar.minWorkspaces", 5),
        /** more workspaces than this go into a menu or a second row */
        maxWorkspaces: opt("bar.maxWorkspaces", 6),
        overflow: opt<"menu" | "rows" | "all">("bar.overflow", "menu"),
        titleLength: opt("bar.titleLength", 30),
        /** options that differ from the shared ones, per bar */
        perEdge: opt<Partial<Record<BarEdge, Partial<EdgeValues>>>>("bar.perEdge", {}),
        /** options of single bar items */
        items: opt<Partial<Record<BarModule, Record<string, unknown>>>>("bar.items", {}),
        collapseTray: opt("bar.collapseTray", false),
        compactStatus: opt("bar.compactStatus", false),
        specialWorkspaces: opt<SpecialWorkspace[]>("bar.specialWorkspaces", [
            { name: "magic", icon: "auto_awesome", label: "Magic", key: "SUPER + S", moveKey: "SUPER + SHIFT + S" },
            { name: "chats", icon: "forum", label: "Chats", key: "SUPER + A", moveKey: "SUPER + SHIFT + A" },
        ]),
    },
    /** by workspace number */
    workspaces: opt<Record<string, WorkspaceLook>>("workspaces", {}),
    /** by action id, see services/shortcuts.ts */
    shortcuts: opt<Record<string, string>>("shortcuts", {}),
    /** own commands with a shortcut */
    commands: opt<{ id: string; command: string; keys: string }[]>("shortcuts.commands", []),
    /** changed shortcuts of hyprland.lua, "" = off. See system/before.lua */
    hyprShortcuts: opt<Record<string, string | undefined>>("shortcuts.hyprland", {}),
    power: {
        /** what "sleep" does */
        sleep: opt<SleepKind>("power.sleep", "suspend"),
        powerButton: opt<ButtonAction>("power.powerButton", "system"),
        sleepButton: opt<ButtonAction>("power.sleepButton", "system"),
        lid: opt<ButtonAction>("power.lid", "system"),
        /** shown in the power menu, in order */
        menu: opt<string[]>("power.menu", ["lock", "sleep", "logout", "reboot", "poweroff", "firmware"]),
    },
    /** minutes without input, 0 = never */
    idle: {
        enabled: opt("idle.enabled", false),
        lock: opt("idle.lock", 10),
        screenOff: opt("idle.screenOff", 12),
        sleep: opt("idle.sleep", 0),
        sleepOnBattery: opt("idle.sleepOnBattery", 20),
        /** also counts while music or a video plays */
        whilePlaying: opt("idle.whilePlaying", false),
    },
    /** by tool id, see lib/tools.ts */
    tools: {
        selected: opt<Record<string, string>>("tools.selected", {}),
        custom: opt<Record<string, string>>("tools.custom", {}),
    },
    /** empty strings mean "detect it" */
    hardware: {
        name: opt("hardware.name", ""),
        backlight: opt("hardware.backlight", ""),
        showCard: opt("hardware.showCard", true),
        showSensors: opt("hardware.showSensors", true),
        showFans: opt("hardware.showFans", true),
        showGpu: opt("hardware.showGpu", true),
        fanPath: opt("hardware.fanPath", ""),
        fanAuto: opt("hardware.fanAuto", "2"),
        fanMax: opt("hardware.fanMax", "0"),
    },
    launcher: {
        searchUrl: opt("launcher.searchUrl", "https://duckduckgo.com/?q={query}"),
    },
    batteryStrip: {
        enabled: opt("batteryStrip.enabled", true),
    },
    battery: {
        /** health = green / yellow, theme = accent colors; both turn red below 20% */
        colors: opt<"health" | "theme">("battery.colors", "health"),
        /** charge line under the battery icon */
        underline: opt("battery.underline", true),
        /** also colored at 100% */
        colorFull: opt("battery.colorFull", true),
    },
    corners: {
        enabled: opt("corners.enabled", true),
        radius: opt("corners.radius", 18),
    },
    notifications: {
        timeout: opt("notifications.timeout", 6000),
    },
    nightLight: {
        temperature: opt("nightLight.temperature", 4500),
    },
    presets: {
        active: opt<"none" | "gaming" | "saver">("presets.active", "none"),
        /** empty = the built-in screen and its fastest / slowest mode */
        highRefresh: opt("presets.highRefresh", ""),
        lowRefresh: opt("presets.lowRefresh", ""),
        monitor: opt("presets.monitor", ""),
        changeRefresh: opt("presets.changeRefresh", true),
        changeEffects: opt("presets.changeEffects", true),
        changePower: opt("presets.changePower", true),
        maxFans: opt("presets.maxFans", true),
    },
    todo: opt<Task[]>("todo", []),
    tasks: {
        /** when to remind of tasks that only have a day, empty = don't */
        remindAt: opt("tasks.remindAt", "09:00"),
        sound: opt("tasks.sound", true),
        weekStart: opt<"auto" | "monday" | "sunday" | "saturday">("tasks.weekStart", "auto"),
    },
    /** Lists hold what is shown, in order. See widget/sidebar/parts.ts for the names. */
    sidebar: {
        side: opt<"left" | "right">("sidebar.side", "right"),
        width: opt("sidebar.width", 420),
        sections: opt<string[]>("sidebar.sections", ["connections", "toggles", "sliders", "performance", "tabs"]),
        buttons: opt<string[]>("sidebar.buttons", ["screenshot", "picker", "settings", "power"]),
        toggles: opt<string[]>("sidebar.toggles", ["dnd", "nightlight", "caffeine", "mic", "dark"]),
        sliders: opt<string[]>("sidebar.sliders", ["volume", "brightness"]),
    },
    media: {
        style: opt<"round" | "card">("media.style", "round"),
        waves: opt<"waves" | "bars" | "off">("media.waves", "waves"),
        coverSize: opt("media.coverSize", 180),
    },
    ai: {
        panel: opt("ai.panel", { x: -1, y: -1, width: 460, height: 640, docked: false }),
        tab: opt<"chat" | "web">("ai.tab", "chat"),
        provider: opt("ai.provider", "gemini"),
        models: opt<Record<string, string>>("ai.models", {
            gemini: "gemini-2.5-flash",
            openai: "gpt-4o-mini",
            ollama: "llama3.2",
        }),
        showThoughts: opt("ai.showThoughts", true),
        look: {
            opacity: opt("ai.look.opacity", 0.97),
            /** blurs what is behind it */
            blur: opt("ai.look.blur", true),
            /** empty = from the theme */
            background: opt("ai.look.background", ""),
            radius: opt("ai.look.radius", 24),
            border: opt("ai.look.border", true),
            fontScale: opt("ai.look.fontScale", 1),
        },
        openaiBaseUrl: opt("ai.openaiBaseUrl", "https://api.openai.com/v1"),
        ollamaUrl: opt("ai.ollamaUrl", "http://localhost:11434"),
        systemPrompt: opt(
            "ai.systemPrompt",
            "You are a helpful assistant inside a Linux desktop shell. Be concise. Use Markdown.",
        ),
    },
}

/** What both bars use unless they have their own value. */
const sharedEdge: { [K in keyof EdgeValues]: Option<EdgeValues[K]> } = {
    style: settings.bar.style,
    height: settings.bar.height,
    opacity: settings.theme.barOpacity,
    padding: settings.bar.padding,
    sidePadding: settings.bar.sidePadding,
    spacing: settings.bar.spacing,
    gap: settings.bar.gap,
}
const EDGE_KEYS = Object.keys(sharedEdge) as (keyof EdgeValues)[]
type EdgeOptions = typeof sharedEdge

const mapEdge = (make: (key: keyof EdgeValues) => unknown) =>
    Object.fromEntries(EDGE_KEYS.map((k) => [k, make(k)])) as EdgeOptions

/** Shape and sizes of one bar. */
export const edgeOptions = (edge: BarEdge) =>
    mapEdge((k) => field<unknown>(settings.bar.perEdge, edge, k, sharedEdge[k] as Option<unknown>))

/** Shape and sizes of both bars: setting one also replaces what the single bars had. */
export const bothEdges = mapEdge((key) => {
    const shared = sharedEdge[key] as Option<unknown>
    const option = (() => shared()) as Option<unknown>
    option.get = shared.get
    option.peek = shared.peek
    option.set = (value) => {
        shared.set(value)
        const { perEdge } = settings.bar
        const own = perEdge.peek()
        if (!own.top?.[key] && own.top?.[key] !== 0 && !own.bottom?.[key] && own.bottom?.[key] !== 0) return
        perEdge.set({ top: { ...own.top, [key]: undefined }, bottom: { ...own.bottom, [key]: undefined } })
    }
    return option
})

export const itemOption = <T>(id: BarModule, prop: string, fallback: T) =>
    field<T>(settings.bar.items, id, prop, fallback)
