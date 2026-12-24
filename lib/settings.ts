import { Accessor, createState } from "gnim"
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

export type SpecialWorkspace = { name: string; icon: string; label: string }

export const settings = {
    theme: {
        mode: opt<"dark" | "light">("theme.mode", "dark"),
        scheme: opt("theme.scheme", "scheme-tonal-spot"),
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
        minWorkspaces: opt("bar.minWorkspaces", 5),
        minimap: opt("bar.minimap", true),
        specialWorkspaces: opt<SpecialWorkspace[]>("bar.specialWorkspaces", [
            { name: "magic", icon: "auto_awesome", label: "Magic" },
            { name: "chats", icon: "forum", label: "Chats" },
        ]),
    },
    batteryStrip: {
        enabled: opt("batteryStrip.enabled", true),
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
        openaiBaseUrl: opt("ai.openaiBaseUrl", "https://api.openai.com/v1"),
        ollamaUrl: opt("ai.ollamaUrl", "http://localhost:11434"),
        systemPrompt: opt(
            "ai.systemPrompt",
            "You are a helpful assistant inside a Linux desktop shell. Be concise. Use Markdown.",
        ),
    },
}
