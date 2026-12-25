// Reading and writing the names of keyboard shortcuts, such as "SUPER + SHIFT + S".

export const MODS = ["SUPER", "CTRL", "ALT", "SHIFT"]
const MOD_ALIASES: Record<string, string> = { WIN: "SUPER", META: "SUPER", MOD4: "SUPER", CONTROL: "CTRL" }

/** "win+shift + s" -> "SUPER + SHIFT + s". Null when it isn't a usable shortcut. */
export function parseKeys(text: string): string | null {
    const parts = text.split("+").map((p) => p.trim()).filter(Boolean)
    const key = parts.pop()
    if (!key || !/^(code:\d+|[\w]+)$/.test(key)) return null
    const mods = parts.map((p) => MOD_ALIASES[p.toUpperCase()] ?? p.toUpperCase())
    if (mods.some((m) => !MODS.includes(m)) || MODS.includes(key.toUpperCase())) return null
    // Letters, Enter and so on would become unusable for typing without Super, Ctrl or Alt.
    if (!mods.some((m) => m !== "SHIFT") && !/^(F\d+|XF86\w+|Print|Pause|Menu|Scroll_Lock|code:\d+)$/.test(key)) return null
    return [...MODS.filter((m) => mods.includes(m)), key.length === 1 ? key.toUpperCase() : key].join(" + ")
}

/** Same string for every spelling of a shortcut. */
export const canonical = (keys: string) => (parseKeys(keys) ?? keys).toLowerCase()

const NAMES: Record<string, string> = {
    comma: ",",
    period: ".",
    slash: "/",
    left: "←",
    right: "→",
    up: "↑",
    down: "↓",
    mouse_up: "Scroll up",
    mouse_down: "Scroll down",
    "mouse:272": "Left mouse button",
    "mouse:273": "Right mouse button",
    "mouse:274": "Middle mouse button",
    xf86audioraisevolume: "Volume up",
    xf86audiolowervolume: "Volume down",
    xf86audiomute: "Mute",
    xf86audiomicmute: "Mic mute",
    xf86audioplay: "Play",
    xf86audiopause: "Pause (media)",
    xf86audionext: "Next (media)",
    xf86audioprev: "Previous (media)",
    xf86monbrightnessup: "Brightness up",
    xf86monbrightnessdown: "Brightness down",
}

/** Names of the keys as people know them, Super first. */
export function keyCaps(keys: string): string[] {
    const place = (part: string) => (MODS.indexOf(part.toUpperCase()) + MODS.length + 1) % (MODS.length + 1)
    return keys
        .replace("SUPER + SHIFT + code:201", "Copilot key")
        .split("+")
        .map((part) => part.trim())
        .filter(Boolean)
        .sort((a, b) => place(a) - place(b))
        .map((part) => {
            const known = NAMES[part.toLowerCase()]
            if (known) return known
            const name = part.replace(/^XF86/, "").replace(/^Launch(\w+)$/, "Extra key $1")
            return /^(SUPER|CTRL|ALT|SHIFT|TAB|ESCAPE)$/i.test(name) ? name[0].toUpperCase() + name.slice(1).toLowerCase() : name
        })
}

export const prettyKeys = (keys: string) => keyCaps(keys).join(" + ")
