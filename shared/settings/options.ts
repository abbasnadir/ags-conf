// Every saved option with its default. The text in quotes is its name in settings.json, so renaming one
// makes users lose what they set.
import { ColorOverrides } from "../lib/color"
import { PICTURES } from "../lib/util"
import { BAR_LAYOUTS, BarLayout, BarModule } from "./bar-layouts"
import { opt } from "./store"
import {
    BarEdge,
    BarStyle,
    BatteryColors,
    BatterySet,
    ButtonAction,
    EdgeValues,
    SavedTheme,
    ScreenPosition,
    SleepKind,
    SpecialWorkspace,
    Surface,
    SurfaceLook,
    Task,
    ThemeValues,
    WallpaperFit,
    WindowAnimation,
    WorkspaceAnimation,
    WorkspaceLook,
    WorkspaceStyle,
} from "./types"

/** Wallpapers that belong to the ready-made themes */
export const THEME_WALLPAPERS = `${SRC}/assets/wallpapers`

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
        /** backgrounds, see surfaces.ts */
        surfaces: opt<Partial<Record<Surface, SurfaceLook>>>("theme.pictures", {}),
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
        directory: opt("wallpaper.directory", `${PICTURES}/Wallpaper`),
        transition: opt("wallpaper.transition", "grow"),
        fit: opt<WallpaperFit>("wallpaper.fit", "fill"),
        /** minutes until another one is picked */
        every: opt<"never" | "15" | "60" | "180" | "1440">("wallpaper.every", "never"),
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
        /** next = one empty workspace is always there to go to */
        emptyWorkspaces: opt<"hide" | "next">("bar.emptyWorkspaces", "hide"),
        /** where workspaces go that have no room in the bar */
        overflow: opt<"menu" | "rows">("bar.overflow", "menu"),
        /** previews of workspaces, 1 = as high as the bar allows */
        previewSize: opt("bar.previewSize", 1),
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
    },
    /** by workspace number */
    workspaces: opt<Record<string, WorkspaceLook>>("workspaces", {}),
    /** by action id, see shared/services/desktop/shortcuts.ts */
    shortcuts: opt<Record<string, string>>("shortcuts", {}),
    /** own commands with a shortcut */
    commands: opt<{ id: string; command: string; keys: string; label?: string }[]>("shortcuts.commands", []),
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
    /** the bar, filled up to the charge level */
    batteryStrip: {
        enabled: opt("batteryStrip.enabled", true),
        /** 1 = as strong as it was made, 2 = twice */
        strength: opt("batteryStrip.strength", 1),
    },
    battery: {
        /** health = green and yellow, theme = accent colors; both turn red when it is low */
        colors: opt<BatterySet>("battery.colors", "health"),
        /** picked colors, each set has its own. See shared/services/devices/battery.ts */
        own: opt<Partial<Record<BatterySet, BatteryColors>>>("battery.own", {}),
        /** below this percentage the color changes */
        medium: opt("battery.medium", 50),
        low: opt("battery.low", 20),
        /** charge line under the battery icon */
        underline: opt("battery.underline", true),
        lineHeight: opt("battery.lineHeight", 3),
        /** the marked end of the charge */
        headShape: opt<"line" | "glow">("battery.headShape", "line"),
        headSize: opt("battery.headSize", 3),
        /** the icon has the color of the charge too, null = unless the status icons have a color of their own */
        colorIcon: opt<boolean | null>("battery.colorIcon", null),
        /** also colored at 100% */
        colorFull: opt("battery.colorFull", true),
    },
    corners: {
        enabled: opt("corners.enabled", true),
        radius: opt("corners.radius", 18),
    },
    notifications: {
        /** milliseconds */
        timeout: opt("notifications.timeout", 6000),
        position: opt<ScreenPosition>("notifications.position", "top-right"),
    },
    /** volume and brightness display */
    osd: {
        /** milliseconds */
        timeout: opt("osd.timeout", 1500),
        position: opt<"top" | "bottom">("osd.position", "top"),
    },
    /** see windows/lock/. The login screen looks the same, if it is used */
    lock: {
        /** "wallpaper", a path, or "" for only the color */
        picture: opt("lock.picture", "wallpaper"),
        /** pixels */
        blur: opt("lock.blur", 24),
        /** of the layer that keeps text readable */
        darkness: opt("lock.darkness", 0.38),
        color: opt("lock.color", ""),
        /** makes it a gradient */
        color2: opt("lock.color2", ""),
        /** split = clock at the top, password at the bottom */
        layout: opt<"center" | "left" | "right" | "split">("lock.layout", "center"),
        textColor: opt("lock.textColor", ""),
        clock: opt("lock.clock", true),
        /** stacked = hours above minutes */
        clockStyle: opt<"line" | "stacked">("lock.clockStyle", "line"),
        clockSize: opt("lock.clockSize", 112),
        clockWeight: opt<"200" | "300" | "500" | "800">("lock.clockWeight", "300"),
        clockColor: opt("lock.clockColor", ""),
        /** empty = the font of the shell */
        clockFont: opt("lock.clockFont", ""),
        /** strftime format, empty = none */
        date: opt("lock.date", "%A, %d %B"),
        dateSize: opt("lock.dateSize", 20),
        /** own text below it */
        text: opt("lock.text", ""),
        avatar: opt("lock.avatar", true),
        avatarSize: opt("lock.avatarSize", 88),
        /** empty = ~/.face */
        face: opt("lock.face", ""),
        userName: opt("lock.userName", true),
        fieldStyle: opt<"filled" | "outline" | "underline">("lock.fieldStyle", "filled"),
        fieldWidth: opt("lock.fieldWidth", 340),
        fieldRadius: opt("lock.fieldRadius", 26),
        fieldColor: opt("lock.fieldColor", ""),
        fieldOpacity: opt("lock.fieldOpacity", 0.82),
        fieldText: opt("lock.fieldText", ""),
        /** text in the empty field, empty = "Password" */
        prompt: opt("lock.prompt", ""),
        button: opt("lock.button", true),
        buttonColor: opt("lock.buttonColor", ""),
        music: opt("lock.music", true),
        /** battery, network and Bluetooth */
        status: opt("lock.status", true),
        power: opt("lock.power", true),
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
