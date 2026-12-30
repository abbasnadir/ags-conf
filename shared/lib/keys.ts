// Reading and writing the names of keyboard shortcuts, such as "SUPER + SHIFT + S".

export const MODS = ["SUPER", "CTRL", "ALT", "SHIFT"]
const MOD_ALIASES: Record<string, string> = { WIN: "SUPER", META: "SUPER", MOD4: "SUPER", CONTROL: "CTRL" }

/**
 * Keys that move the cursor, delete or type a number. They can be shortcuts on their own, but then don't do that anymore.
 * The other half of the numpad has the same names, because Hyprland looks at the keys as if Num Lock was off.
 */
const EDITING = /^(Insert|Delete|Home|End|Page_Up|Page_Down|Prior|Next|Left|Right|Up|Down|KP_\w+)$/i
/** Keys that type nothing. "code:" and a number is for those without a name. */
const EXTRA = /^(F\d+|XF86\w+|Print|Sys_Req|Pause|Break|Menu|Scroll_Lock|Num_Lock|Help|Undo|Redo|Find|Cancel|Select|Execute|code:\d+)$/

/** Numbers of keys that have a name and type something, move on or delete. Enter would be missing on the lock screen. */
const isTyping = (key: string) => {
    const code = Number(key.match(/^code:(\d+)$/)?.[1])
    return (code >= 9 && code <= 65) || [94, 97, 104].includes(code)
}

const isAlone = (mods: string[]) => !mods.some((m) => m !== "SHIFT")

/** "win+shift + s" -> "SUPER + SHIFT + s". Null when it isn't a usable shortcut. */
export function parseKeys(text: string): string | null {
    const parts = text.split("+").map((p) => p.trim()).filter(Boolean)
    const key = parts.pop()
    if (!key || !/^(code:\d+|[\w]+)$/.test(key)) return null
    const mods = parts.map((p) => MOD_ALIASES[p.toUpperCase()] ?? p.toUpperCase())
    if (mods.some((m) => !MODS.includes(m)) || MODS.includes(key.toUpperCase())) return null
    // A shortcut takes its key away from all programs, so with "A" alone you couldn't type an "a" anymore.
    if (isAlone(mods) && ((!EXTRA.test(key) && !EDITING.test(key)) || isTyping(key))) return null
    return [...MODS.filter((m) => mods.includes(m)), key.length === 1 ? key.toUpperCase() : key].join(" + ")
}

/** Whether programs would miss this key, so it's better to ask first */
export function isEditing(keys: string) {
    const parts = keys.split(" + ")
    return EDITING.test(parts.at(-1)!) && isAlone(parts.slice(0, -1))
}

/**
 * Name of a key for Hyprland, from its number and name in GTK. GTK leaves out the "XF86" of extra keys, such as the
 * calculator, and has no name for some. Null when it can't be written with a name.
 */
export function hyprlandName(keyval: number, name: string | null): string | null {
    if (!name || !/^\w+$/.test(name) || name.startsWith("0x")) return null
    if (keyval < 0x10080000 || keyval > 0x1008ffff) return name
    // These two are called something else there.
    return name === "WindowClear" || name === "SelectButton" ? null : `XF86${name}`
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
    kp_insert: "Numpad 0",
    kp_end: "Numpad 1",
    kp_down: "Numpad 2",
    kp_next: "Numpad 3",
    kp_page_down: "Numpad 3",
    kp_left: "Numpad 4",
    kp_begin: "Numpad 5",
    kp_right: "Numpad 6",
    kp_home: "Numpad 7",
    kp_up: "Numpad 8",
    kp_prior: "Numpad 9",
    kp_page_up: "Numpad 9",
    kp_delete: "Numpad .",
    kp_enter: "Numpad Enter",
    kp_add: "Numpad plus",
    kp_subtract: "Numpad −",
    kp_multiply: "Numpad ×",
    kp_divide: "Numpad ÷",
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
            if (part.length === 1) return part.toUpperCase()
            const name = part.replace(/^XF86/, "").replace(/^Launch(\w+)$/, "Extra key $1").replace(/^code:(\d+)$/, "Key $1")
            return /^(SUPER|CTRL|ALT|SHIFT|TAB|ESCAPE)$/i.test(name) ? name[0].toUpperCase() + name.slice(1).toLowerCase() : name
        })
}

export const prettyKeys = (keys: string) => keyCaps(keys).join(" + ")
