// Which options belong to a theme. Each of these groups is either different in every theme or the same in all of them, which the
// user can change. Every option that isn't here is always the same, such as those about power, shortcuts and hardware.
import { Look, Scope } from "./types"

export type GroupId =
    | "colors" | "wallpaper" | "backgrounds" | "decor" | "shape" | "font" | "bar" | "items" | "battery" | "animations" | "lock" | "media" | "chat"
    | "layout" | "sidebar"
/** `usual` is where a group belongs until the user moves it. */
export type Group = { id: GroupId; label: string; icon: string; hint?: string; usual: Scope; keys: string[] }

const named = (prefix: string, names: string) => names.split(" ").map((name) => `${prefix}.${name}`)

export const GROUPS: Group[] = [
    { id: "colors", label: "Colors", icon: "palette", usual: "theme", keys: named("theme", "scheme source seed overrides") },
    { id: "wallpaper", label: "Wallpaper", icon: "wallpaper", usual: "theme", keys: ["wallpaper.current"] },
    { id: "backgrounds", label: "Backgrounds", icon: "gradient", hint: "Of windows, bars and the sidebar", usual: "theme", keys: ["theme.pictures", "theme.swapped", "theme.panelOpacity"] },
    { id: "decor", label: "Pictures next to the bars", icon: "image", usual: "theme", keys: ["theme.decor"] },
    { id: "shape", label: "Rounded corners", icon: "rounded_corner", usual: "theme", keys: ["theme.roundness", "corners.enabled", "corners.radius"] },
    { id: "font", label: "Font of the shell", icon: "text_fields", usual: "theme", keys: named("theme", "font fontWeight fontItalic") },
    {
        id: "bar",
        label: "Shape and size of the bars",
        icon: "toolbar",
        usual: "theme",
        keys: ["theme.barOpacity", ...named("bar", "height padding sidePadding spacing gap style perEdge workspaceStyle previewSize")],
    },
    { id: "items", label: "Colors and sizes of bar items", icon: "crop_16_9", usual: "theme", keys: ["bar.items", "workspaces"] },
    {
        id: "battery",
        label: "Look of the battery",
        icon: "battery_5_bar",
        usual: "theme",
        keys: [...named("batteryStrip", "enabled strength"), ...named("battery", "colors own underline lineHeight headShape headSize colorIcon colorFull")],
    },
    { id: "animations", label: "Kind of animations", icon: "animation", usual: "theme", keys: named("animations", "popups windows workspaces magic") },
    {
        id: "lock",
        label: "Look of the lock screen",
        icon: "lock",
        usual: "theme",
        keys: named(
            "lock",
            "picture blur darkness color color2 layout textColor clock clockStyle clockSize clockWeight clockColor clockFont dateSize avatar avatarSize userName fieldStyle fieldWidth fieldRadius fieldColor fieldOpacity fieldText buttonColor effect curve",
        ),
    },
    { id: "media", label: "Look of the music player", icon: "music_note", usual: "theme", keys: named("media", "style waves coverSize") },
    { id: "chat", label: "Look of the AI chat", icon: "smart_toy", usual: "theme", keys: named("ai.look", "opacity blur background radius") },
    { id: "layout", label: "What is in the bars", icon: "view_week", usual: "all", keys: ["bar.modules"] },
    { id: "sidebar", label: "Place and content of the sidebar", icon: "dock_to_right", usual: "all", keys: named("sidebar", "side width sections buttons toggles sliders") },
]

const groups = new Map(GROUPS.flatMap((group) => group.keys.map((key) => [key, group])))
/** Undefined for options that are the same in every theme */
export const groupOf = (key: string) => groups.get(key)
export const groupCalled = (id: GroupId) => GROUPS.find((g) => g.id === id)!
export const LOOK_KEYS = [...groups.keys()]

/** In these, only the look belongs to a theme. What an item shows and the names of workspaces don't. */
const FIELDS: Record<string, string[]> = {
    "bar.items": ["color", "background", "layout", "timeSize", "dateSize", "weight", "size"],
    workspaces: ["color", "look"],
}
export const isMixed = (key: string) => Object.hasOwn(FIELDS, key)

type Entries = Record<string, Record<string, unknown> | undefined>

/** Only the part of an option that belongs to a theme, or only the rest */
export function partOf(key: string, value: unknown, which: "look" | "rest"): Look {
    const isWanted = (field: string) => FIELDS[key].includes(field) === (which === "look")
    const parts = Object.entries((value ?? {}) as Entries).map(([id, entry]) => [id, Object.fromEntries(Object.entries(entry ?? {}).filter(([field, v]) => v !== undefined && isWanted(field)))] as const)
    return Object.fromEntries(parts.filter(([, entry]) => Object.keys(entry).length))
}

/** Puts both parts together again. */
export function joined(look: unknown, rest: unknown): Look {
    const [one, two] = [(look ?? {}) as Entries, (rest ?? {}) as Entries]
    return Object.fromEntries([...new Set([...Object.keys(two), ...Object.keys(one)])].map((id) => [id, { ...two[id], ...one[id] }]))
}
