// Every saved option with its default. The text in quotes is its name in settings.json, so renaming one
// makes users lose what they set.
import { ColorOverrides } from "../lib/color"
import { HOME } from "../lib/util"
import { BAR_LAYOUTS, BarLayout, BarModule } from "./bar-layouts"
import { opt } from "./store"
import {
    BarEdge,
    BarStyle,
    ButtonAction,
    EdgeValues,
    SavedTheme,
    SleepKind,
    SpecialWorkspace,
    Surface,
    Task,
    ThemeValues,
    WindowAnimation,
    WorkspaceAnimation,
    WorkspaceLook,
    WorkspaceStyle,
} from "./types"

/** Wallpapers that belong to the ready-made themes */
export const THEME_WALLPAPERS = `${HOME}/.config/ags/assets/wallpapers`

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
    animations: {
        /** of the shell itself */
        speed: opt<"off" | "fast" | "normal" | "slow">("animations.speed", "normal"),
        popups: opt<"slide" | "fade" | "swing">("animations.popups", "slide"),
        /** Hyprland's, see shared/services/look/hyprland-animations.ts */
        workspaces: opt<WorkspaceAnimation>("animations.workspaces", "config"),
        magic: opt<WorkspaceAnimation>("animations.magic", "config"),
        windows: opt<WindowAnimation>("animations.windows", "config"),
    },
    /** see shared/services/look/custom-css.ts */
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
        /** from older versions: pins the first workspaces that have no `pinned` of their own */
        showEmpty: opt("bar.showEmpty", false),
        minWorkspaces: opt("bar.minWorkspaces", 5),
        /** more workspaces than this go into a menu or a second row */
        maxWorkspaces: opt("bar.maxWorkspaces", 6),
        overflow: opt<"menu" | "rows" | "all">("bar.overflow", "menu"),
        /** previews of workspaces, 1 = as high as the bar allows */
        previewSize: opt("bar.previewSize", 1),
        magicPreviewSize: opt("bar.magicPreviewSize", 1),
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
    overview: {
        /** size of a workspace, 1 = as big as the screen has room for */
        scale: opt("overview.scale", 0.9),
        perRow: opt("overview.perRow", 5),
        /** magic workspaces, compared to the others */
        magicSize: opt("overview.magicSize", 1),
    },
    /** by workspace number */
    workspaces: opt<Record<string, WorkspaceLook>>("workspaces", {}),
    /** by action id, see shared/services/desktop/shortcuts.ts */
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
    /** opens the sign-in page of networks that have one */
    openPortal: opt("network.openPortal", true),
    /** by tool id, see shared/lib/tools.ts */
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
    /** Lists hold what is shown, in order. See sidebar-parts.ts for the names. */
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
        /** id of the open chat, empty = a new one. See shared/services/desktop/ai/history.ts */
        chat: opt("ai.chat", ""),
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
