// Every saved option with its default. The text in quotes is its name in settings.json, so renaming one
// makes users lose what they set. The last part is what the file may have there, see store.ts.
//
// Those that decide how the shell looks can have another value in every theme, see scopes.ts.
//
// Shortcuts and AI services have files of their own, because they aren't part of how the shell looks: nobody loses them with
// the settings, or shares them.
import { between, color, dateFormat, either, id, keys, line, listOf, MANY, mapOf, matching, minutes, note, oneOf, path, time, webAddress } from "../lib/check"
import { folderStyle, ownPicture, picture, READY_THEME_FOLDER, readyStyle } from "../lib/pictures/pictures"
import { PICTURES } from "../lib/util"
import { BAR_LAYOUTS, BarModule } from "./bar-layouts"
import {
    barItems,
    barLayout,
    barStyle,
    batterySets,
    buttonAction,
    changes,
    decorParts,
    edges,
    hyprlandKeys,
    keysOfWorkspaces,
    magicWorkspaces,
    overrides,
    ownStyles,
    panel,
    shortcutKeys,
    surfaces,
    swaps,
    tasks,
    workspaceAnimation,
    workspaces,
    workspaceStyle,
} from "./schema"
import { finishLoading, opt, optIn, ownFile } from "./store"
import { Changes, DecorPart, Scope, Surface, SurfaceLook, Swap } from "./types"

/** "driver/pwm1_enable" or a file in /sys, see shared/services/devices/fans.ts */
const fanFile = matching(/^$|^\w+\/pwm\d+_enable$|^\/sys\/(?!.*\.\.)[\w/.:-]+$/)

const fontWeight = matching(/^[1-9]00$/)
const shortcut = optIn("shortcuts.json")
const ai = optIn("ai.json")

export const settings = {
    theme: {
        mode: opt("theme.mode", "dark", oneOf("dark", "light")),
        scheme: opt("theme.scheme", "scheme-tonal-spot", matching(/^scheme-[a-z-]+$/)),
        /** what the palette is generated from */
        source: opt("theme.source", "wallpaper", oneOf("wallpaper", "color")),
        seed: opt("theme.seed", "#8ab4f8", (v) => color(v) || undefined),
        /** hand-picked colors that win over the generated ones */
        overrides: opt("theme.overrides", {}, overrides),
        /** corner radius multiplier, 0 = square */
        roundness: opt("theme.roundness", 1, between(0, 3)),
        barOpacity: opt("theme.barOpacity", 0.4, between(0, 1)),
        panelOpacity: opt("theme.panelOpacity", 0.97, between(0, 1)),
        /** empty = the default font */
        font: opt("theme.font", "", line),
        /** of normal text, "" = as designed. What is bolder or lighter changes as much. */
        fontWeight: opt("theme.fontWeight", "", either(oneOf(""), fontWeight)),
        fontItalic: opt("theme.fontItalic", false),
        fontScale: opt("theme.fontScale", 1, between(0.5, 2)),
        /**
         * The style of the theme in use, which decides this: a ready-made one with pictures, a folder in assets/themes, or "themes/"
         * and the name of your own one. "" = only colors
         */
        style: opt<string>("theme.style", "", either(oneOf(""), either(readyStyle, folderStyle))),
        /** The theme in use: the name of a ready-made one, or "themes/" and the name of your own. See shared/services/look/themes/active-theme.ts */
        selected: opt("theme.selected", "", line),
        /** Without its styles until it is picked again, because they weren't allowed or stopped the shell */
        plain: opt("theme.plain", false),
        /** What you changed in this theme but didn't save in it. See shared/services/look/themes/theme-in-use.ts */
        unsaved: opt<Changes>("theme.unsaved", {}, changes),
        /** Groups of options that you moved, see scopes.ts */
        scopes: opt<Record<string, Scope>>("theme.scopes", {}, mapOf(id, oneOf("theme", "all"))),
        /** also writes kitty/hyprland color files */
        applyToApps: opt("theme.applyToApps", true),
        /** backgrounds, see surfaces.ts */
        surfaces: opt<Partial<Record<Surface, SurfaceLook>>>("theme.pictures", {}, surfaces),
        /** pictures next to the bars, see shared/services/look/decor.ts */
        decor: opt<Record<string, DecorPart>>("theme.decor", {}, decorParts),
        /** instead of pictures in the CSS of a theme, see shared/services/look/css/css-pictures.ts */
        swapped: opt<Record<string, Swap>>("theme.swapped", {}, swaps),
    },
    animations: {
        /** of the shell itself */
        speed: opt("animations.speed", "normal", oneOf("off", "fast", "normal", "slow")),
        popups: opt("animations.popups", "slide", oneOf("slide", "fade", "swing")),
        /** Hyprland's, see shared/services/look/hyprland-animations.ts */
        workspaces: opt("animations.workspaces", "config", workspaceAnimation),
        magic: opt("animations.magic", "config", workspaceAnimation),
        windows: opt("animations.windows", "config", oneOf("config", "pop", "slide", "unfold", "none")),
    },
    /** see shared/services/look/css/custom-css.ts */
    css: {
        enabled: opt("css.enabled", true),
        /** Those for all themes. The ones of a theme are in its folder. */
        own: ownFile("css.json", [], ownStyles),
    },
    wallpaper: {
        current: opt("wallpaper.current", `${READY_THEME_FOLDER}/midnight/pictures/midnight.jpg`, picture),
        /** A new one is only for dark or only for light, in themes that have a wallpaper for each */
        perMode: opt("wallpaper.perMode", false),
        directory: opt("wallpaper.directory", `${PICTURES}/Wallpaper`, path),
        transition: opt("wallpaper.transition", "grow", id),
        fit: opt("wallpaper.fit", "fill", oneOf("fill", "fit", "center")),
        /** minutes until another one is picked */
        every: opt("wallpaper.every", "never", oneOf("never", "15", "60", "180", "1440")),
        /** The last one that nobody picked */
        cameByItself: opt("wallpaper.cameByItself", "", path),
    },
    bar: {
        height: opt("bar.height", 46, between(20, 120)),
        /** space above and below the items */
        padding: opt("bar.padding", 3, between(0, 40)),
        /** space before the first and after the last item */
        sidePadding: opt("bar.sidePadding", 8, between(0, 200)),
        spacing: opt("bar.spacing", 6, between(0, 100)),
        /** distance to the screen edges when floating */
        gap: opt("bar.gap", 8, between(0, 100)),
        modules: opt("bar.modules", BAR_LAYOUTS[0].layout, barLayout),
        style: opt("bar.style", "full", barStyle),
        workspaceStyle: opt("bar.workspaceStyle", "preview", workspaceStyle),
        /** next = one empty workspace is always there to go to */
        emptyWorkspaces: opt("bar.emptyWorkspaces", "hide", oneOf("hide", "next")),
        /** where workspaces go that have no room in the bar */
        overflow: opt("bar.overflow", "menu", oneOf("menu", "rows")),
        /** previews of workspaces, 1 = as high as the bar allows */
        previewSize: opt("bar.previewSize", 1, between(0.3, 1)),
        titleLength: opt("bar.titleLength", 30, between(5, 200)),
        /** options that differ from the shared ones, per bar */
        perEdge: opt("bar.perEdge", {}, edges),
        /** options of single bar items */
        items: opt<Partial<Record<BarModule, Record<string, unknown>>>>("bar.items", {}, barItems),
        collapseTray: opt("bar.collapseTray", false),
        compactStatus: opt("bar.compactStatus", false),
        specialWorkspaces: shortcut("bar.specialWorkspaces", [
            { name: "magic", icon: "auto_awesome", label: "Magic", key: "SUPER + S", moveKey: "SUPER + SHIFT + S" },
            { name: "chats", icon: "forum", label: "Chats", key: "SUPER + A", moveKey: "SUPER + SHIFT + A" },
        ], magicWorkspaces),
    },
    overview: {
        /** size of a workspace, 1 = as big as the screen has room for */
        scale: opt("overview.scale", 0.9, between(0.2, 1)),
    },
    /** by workspace number */
    workspaces: opt("workspaces", {}, workspaces),
    workspaceKeys: shortcut("workspaces.keys", {}, keysOfWorkspaces),
    /** by action id, see shared/services/desktop/shortcuts/shortcuts.ts */
    shortcuts: shortcut("shortcuts", {}, shortcutKeys),
    /** changed shortcuts of hyprland.lua, "" = off. See system/hyprland/before.lua */
    hyprShortcuts: shortcut<Record<string, string | undefined>>("shortcuts.hyprland", {}, hyprlandKeys),
    /** keys that do what hyprland.lua says, as long as it uses them, and otherwise what the shell uses them for */
    hyprKeysFirst: shortcut("shortcuts.hyprlandFirst", [], listOf(keys, MANY)),
    power: {
        /** what "sleep" does */
        sleep: opt("power.sleep", "suspend", oneOf("suspend", "suspend-then-hibernate", "hybrid-sleep", "hibernate")),
        powerButton: opt("power.powerButton", "system", buttonAction),
        sleepButton: opt("power.sleepButton", "system", buttonAction),
        lid: opt("power.lid", "system", buttonAction),
        /** shown in the power menu, in order */
        menu: opt("power.menu", ["lock", "sleep", "logout", "reboot", "poweroff", "firmware"], listOf(id)),
    },
    /** the clipboard history, when logging out. See shared/services/desktop/clipboard-history.ts */
    forgetCopied: opt("clipboard.forget", false),
    /** minutes without input, 0 = never */
    idle: {
        enabled: opt("idle.enabled", false),
        lock: opt("idle.lock", 10, minutes),
        screenOff: opt("idle.screenOff", 12, minutes),
        sleep: opt("idle.sleep", 0, minutes),
        sleepOnBattery: opt("idle.sleepOnBattery", 20, minutes),
        /** also counts while music or a video plays */
        whilePlaying: opt("idle.whilePlaying", false),
    },
    /** opens the sign-in page of networks that have one */
    openPortal: opt("network.openPortal", true),
    /** by tool id, see shared/lib/tools.ts */
    tools: {
        /** "custom" = the command in commands.ts */
        selected: opt("tools.selected", {}, mapOf(id, id)),
    },
    /** empty strings mean "detect it" */
    hardware: {
        name: opt("hardware.name", "", line),
        backlight: opt("hardware.backlight", "", matching(/^[\w:.-]*$/)),
        showSensors: opt("hardware.showSensors", true),
        showFans: opt("hardware.showFans", true),
        showGpu: opt("hardware.showGpu", true),
        fanPath: opt("hardware.fanPath", "", fanFile),
        fanAuto: opt("hardware.fanAuto", "2", matching(/^\d{1,3}$/)),
        fanMax: opt("hardware.fanMax", "0", matching(/^\d{1,3}$/)),
    },
    launcher: {
        searchUrl: opt("launcher.searchUrl", "https://duckduckgo.com/?q={query}", webAddress),
    },
    /** the bar, filled up to the charge level */
    batteryStrip: {
        enabled: opt("batteryStrip.enabled", true),
        /** 1 = as strong as it was made, 2 = twice */
        strength: opt("batteryStrip.strength", 1, between(0, 5)),
    },
    battery: {
        /** health = green and yellow, theme = accent colors; both turn red when it is low */
        colors: opt("battery.colors", "health", oneOf("health", "theme")),
        /** picked colors, each set has its own. See shared/services/devices/battery.ts */
        own: opt("battery.own", {}, batterySets),
        /** below this percentage the color changes */
        medium: opt("battery.medium", 50, between(0, 100)),
        low: opt("battery.low", 20, between(0, 100)),
        /** charge line under the battery icon */
        underline: opt("battery.underline", true),
        lineHeight: opt("battery.lineHeight", 3, between(1, 20)),
        /** the marked end of the charge */
        headShape: opt("battery.headShape", "line", oneOf("line", "glow")),
        headSize: opt("battery.headSize", 3, between(1, 200)),
        /** the icon has the color of the charge too, null = unless the status icons have a color of their own */
        colorIcon: opt<boolean | null>("battery.colorIcon", null, (v) => (v === null || typeof v === "boolean" ? v : undefined)),
        /** also colored at 100% */
        colorFull: opt("battery.colorFull", true),
    },
    corners: {
        enabled: opt("corners.enabled", true),
        radius: opt("corners.radius", 18, between(0, 100)),
    },
    notifications: {
        /** milliseconds */
        timeout: opt("notifications.timeout", 6000, between(1000, 120000)),
        position: opt("notifications.position", "top-right", oneOf("top-left", "top", "top-right", "bottom-left", "bottom", "bottom-right")),
    },
    /** volume and brightness display */
    osd: {
        /** milliseconds */
        timeout: opt("osd.timeout", 1500, between(300, 30000)),
        position: opt("osd.position", "top", oneOf("top", "bottom")),
    },
    /** for hyprlock, see windows/lock/. The login screen looks the same, if it is used */
    lock: {
        /** hyprlock with the hyprlock.conf of the user instead of these options */
        ownConfig: opt("lock.ownConfig", false),
        /** the one with the clock and the password, empty = all */
        screen: opt("lock.screen", "", line),
        /** needs fprintd */
        fingerprint: opt("lock.fingerprint", false),
        /** "wallpaper", a path, or "" for only the color */
        picture: opt("lock.picture", "wallpaper", either(oneOf("wallpaper"), picture)),
        /** pixels */
        blur: opt("lock.blur", 24, between(0, 60)),
        /** of the layer that keeps text readable */
        darkness: opt("lock.darkness", 0.38, between(0, 1)),
        color: opt("lock.color", "", color),
        /** makes it a gradient */
        color2: opt("lock.color2", "", color),
        /** split = clock at the top, password at the bottom */
        layout: opt("lock.layout", "center", oneOf("center", "left", "right", "split")),
        textColor: opt("lock.textColor", "", color),
        clock: opt("lock.clock", true),
        /** stacked = hours above minutes */
        clockStyle: opt("lock.clockStyle", "line", oneOf("line", "stacked")),
        clockSize: opt("lock.clockSize", 112, between(20, 400)),
        clockWeight: opt<string>("lock.clockWeight", "300", fontWeight),
        clockColor: opt("lock.clockColor", "", color),
        /** empty = the font of the shell */
        clockFont: opt("lock.clockFont", "", line),
        /** strftime format, empty = none */
        date: opt("lock.date", "%A, %d %B", dateFormat),
        dateSize: opt("lock.dateSize", 20, between(8, 100)),
        /** own text below it */
        text: opt("lock.text", "", note),
        avatar: opt("lock.avatar", true),
        avatarSize: opt("lock.avatarSize", 88, between(20, 400)),
        /** empty = ~/.face */
        face: opt("lock.face", "", ownPicture),
        userName: opt("lock.userName", true),
        fieldStyle: opt("lock.fieldStyle", "filled", oneOf("filled", "outline", "underline")),
        fieldWidth: opt("lock.fieldWidth", 340, between(150, 1000)),
        fieldRadius: opt("lock.fieldRadius", 26, between(0, 60)),
        fieldColor: opt("lock.fieldColor", "", color),
        fieldOpacity: opt("lock.fieldOpacity", 0.82, between(0, 1)),
        fieldText: opt("lock.fieldText", "", color),
        /** text in the empty field, empty = "Password" */
        prompt: opt("lock.prompt", "", line),
        /** only the login screen has one */
        button: opt("lock.button", true),
        buttonColor: opt("lock.buttonColor", "", color),
        music: opt("lock.music", true),
        /** battery, network and Bluetooth */
        status: opt("lock.status", true),
        power: opt("lock.power", true),
        /** what a button does under the mouse, see shared/services/look/css/lock-css.ts */
        effect: opt("lock.effect", "morph", oneOf("morph", "grow", "lift", "glow", "none")),
        curve: opt("lock.curve", "springy", oneOf("smooth", "springy", "snappy", "even")),
        /** other users and sessions, and logging out */
        session: opt("lock.session", true),
    },
    nightLight: {
        temperature: opt("nightLight.temperature", 4500, between(1000, 10000)),
    },
    presets: {
        active: opt("presets.active", "none", oneOf("none", "gaming", "saver")),
        /** empty = the built-in screen and its fastest / slowest mode */
        highRefresh: opt("presets.highRefresh", "", line),
        lowRefresh: opt("presets.lowRefresh", "", line),
        monitor: opt("presets.monitor", "", line),
        changeRefresh: opt("presets.changeRefresh", true),
        changeEffects: opt("presets.changeEffects", true),
        changePower: opt("presets.changePower", true),
        maxFans: opt("presets.maxFans", true),
    },
    /** in a file of its own, because tasks aren't settings */
    todo: ownFile("tasks.json", [], tasks),
    tasks: {
        /** when to remind of tasks that only have a day, empty = don't */
        remindAt: opt("tasks.remindAt", "09:00", either(oneOf(""), time)),
        sound: opt("tasks.sound", true),
        weekStart: opt("tasks.weekStart", "auto", oneOf("auto", "monday", "sunday", "saturday")),
    },
    /** Lists hold what is shown, in order. See sidebar-parts.ts for the names. */
    sidebar: {
        side: opt("sidebar.side", "right", oneOf("left", "right")),
        width: opt("sidebar.width", 420, between(320, 900)),
        sections: opt("sidebar.sections", ["connections", "toggles", "sliders", "performance", "tabs"], listOf(id)),
        buttons: opt("sidebar.buttons", ["screenshot", "picker", "settings", "power"], listOf(id)),
        toggles: opt("sidebar.toggles", ["dnd", "nightlight", "caffeine", "mic", "dark"], listOf(id)),
        sliders: opt("sidebar.sliders", ["volume", "brightness"], listOf(id)),
    },
    media: {
        style: opt("media.style", "round", oneOf("round", "card")),
        waves: opt("media.waves", "waves", oneOf("waves", "bars", "off")),
        coverSize: opt("media.coverSize", 180, between(80, 500)),
    },
    ai: {
        panel: opt("ai.panel", { x: -1, y: -1, width: 460, height: 640, docked: false }, panel),
        tab: opt("ai.tab", "chat", oneOf("chat", "web")),
        provider: ai("ai.provider", "gemini", id),
        models: ai<Record<string, string>>(
            "ai.models",
            { gemini: "gemini-2.5-flash", openai: "gpt-4o-mini", ollama: "llama3.2" },
            mapOf(id, line),
        ),
        showThoughts: opt("ai.showThoughts", true),
        /** id of the open chat, empty = a new one. See shared/services/desktop/ai/history.ts */
        chat: ai("ai.chat", "", matching(/^[\w-]{0,100}$/)),
        look: {
            opacity: opt("ai.look.opacity", 0.97, between(0.2, 1)),
            /** blurs what is behind it */
            blur: opt("ai.look.blur", true),
            /** empty = from the theme */
            background: opt("ai.look.background", "", color),
            radius: opt("ai.look.radius", 24, between(0, 60)),
            fontScale: opt("ai.look.fontScale", 1, between(0.5, 2)),
        },
        openaiBaseUrl: ai("ai.openaiBaseUrl", "https://api.openai.com/v1", webAddress),
        ollamaUrl: ai("ai.ollamaUrl", "http://localhost:11434", webAddress),
        systemPrompt: ai(
            "ai.systemPrompt",
            "You are a helpful assistant inside a Linux desktop shell. Be concise. Use Markdown.",
        ),
    },
}

finishLoading()
