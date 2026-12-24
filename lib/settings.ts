import { Accessor, createState } from "gnim"
import type { ColorOverrides } from "./color"
import { CONFIG_DIR, HOME, ensureDir, readText, writeText, debounce } from "./util"

const FILE = `${CONFIG_DIR}/settings.json`

let stored: Record<string, unknown> = {}
try {
    stored = JSON.parse(readText(FILE) ?? "{}")
} catch (e) {
    console.error("settings.json is invalid, using defaults:", e)
}

const save = debounce(300, () => {
    ensureDir(CONFIG_DIR)
    writeText(FILE, JSON.stringify(stored, null, 2))
})

export interface Option<T> {
    (): T
    get: Accessor<T>
    set(value: T): void
    peek(): T
}

function opt<T>(key: string, fallback: T): Option<T> {
    const initial = key in stored ? (stored[key] as T) : fallback
    const [get, setState] = createState<T>(initial)
    const option = (() => get()) as Option<T>
    option.get = get
    option.peek = () => get.peek()
    option.set = (value: T) => {
        setState(value)
        stored[key] = value
        save()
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

export type SpecialWorkspace = { name: string; icon: string; label: string }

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
        saved: opt<{ name: string; values: ThemeValues }[]>("theme.saved", []),
        /** also writes kitty/hyprland color files */
        applyToApps: opt("theme.applyToApps", true),
    },
    wallpaper: {
        current: opt("wallpaper.current", `${HOME}/Pictures/Wallpaper/wallpaper.png`),
        directory: opt("wallpaper.directory", `${HOME}/Pictures/Wallpaper`),
        transition: opt("wallpaper.transition", "grow"),
    },
    bar: {
        height: opt("bar.height", 46),
        modules: opt<BarLayout>("bar.modules", BAR_LAYOUTS[0].layout),
        style: opt<"full" | "floating" | "islands">("bar.style", "full"),
        workspaceStyle: opt<"preview" | "numbers" | "dots">("bar.workspaceStyle", "preview"),
        minWorkspaces: opt("bar.minWorkspaces", 5),
        /** more workspaces than this go into a menu or a second row */
        maxWorkspaces: opt("bar.maxWorkspaces", 6),
        overflow: opt<"menu" | "rows" | "all">("bar.overflow", "menu"),
        titleLength: opt("bar.titleLength", 30),
        collapseTray: opt("bar.collapseTray", false),
        compactStatus: opt("bar.compactStatus", false),
        specialWorkspaces: opt<SpecialWorkspace[]>("bar.specialWorkspaces", [
            { name: "magic", icon: "auto_awesome", label: "Magic" },
            { name: "chats", icon: "forum", label: "Chats" },
        ]),
    },
    batteryStrip: {
        enabled: opt("batteryStrip.enabled", true),
    },
    battery: {
        /** health = green / yellow / red, theme = colors from the palette */
        colors: opt<"health" | "theme">("battery.colors", "health"),
        /** charge line under the battery icon */
        underline: opt("battery.underline", true),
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
        highRefresh: opt("presets.highRefresh", "1920x1080@144"),
        lowRefresh: opt("presets.lowRefresh", "1920x1080@60"),
        monitor: opt("presets.monitor", "eDP-1"),
    },
    todo: opt<{ text: string; done: boolean }[]>("todo", []),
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
        openaiBaseUrl: opt("ai.openaiBaseUrl", "https://api.openai.com/v1"),
        ollamaUrl: opt("ai.ollamaUrl", "http://localhost:11434"),
        systemPrompt: opt(
            "ai.systemPrompt",
            "You are a helpful assistant inside a Linux desktop shell. Be concise. Use Markdown.",
        ),
    },
}
