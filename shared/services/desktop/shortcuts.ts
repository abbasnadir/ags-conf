// All keyboard shortcuts in one list: those of the shell, of the workspaces, your own commands, and
// everything in hyprland.lua.
//
// hyprland.lua comes first. When it has a shortcut for something, that is the one shown and changed
// everywhere, and a default of the shell is only used when nothing there does the same or uses the
// same keys. The file itself is never written, see hyprland-keys.ts and system/before.lua.
//
// Shortcuts that only the shell knows are written to ~/.config/hypr/ags/binds.lua, which shell.lua loads
// when Hyprland starts, and applied to the running Hyprland right away.
import { createComputed } from "gnim"
import { evalLua, hypr, json, luaStr } from "../../lib/hyprland"
import { canonical, MODS, parseKeys, prettyKeys } from "../../lib/keys"
import { debounce, ensureDir, HOME, readText, writeText } from "../../lib/util"
import { settings } from "../../settings/options"
import {
    changeHyprKey,
    describeKey,
    HyprKey,
    hyprKeys,
    hyprKeyUser,
    keyGroup,
    loadHyprKeys,
    purposeOf,
    releaseHyprKey,
} from "./hyprland-keys"
import { lookOf, setLook, workspaceTitle } from "./workspaces"

const FILE = `${HOME}/.config/hypr/ags/binds.lua`

export const GROUPS = [
    "Open",
    "Screenshots",
    "Look",
    "Power",
    "Programs",
    "Workspaces",
    "Windows",
    "Sound and brightness",
] as const
export type Group = (typeof GROUPS)[number]

export interface Shortcut {
    id: string
    group: Group
    label: string
    /** what it does, to find the same in hyprland.lua */
    purpose: string
    lua: string
    /** keys it has when nobody chose any */
    fallback: string
    /** keys chosen in Customize, "" = none, undefined = never changed */
    own: () => string | undefined
    setOwn: (keys?: string) => void
    /** id of the one in hyprland.lua, for shortcuts that only exist there */
    entry?: string
    /** seldom used, so not shown right away */
    more?: boolean
}

// ---------------------------------------------------------------- the shell

type Action = { id: string; group: Group; label: string; keys: string; request: string; more?: boolean }

const ACTIONS: Action[] = [
    { id: "launcher", group: "Open", label: "App launcher", keys: "SUPER + R", request: "launcher" },
    { id: "overview", group: "Open", label: "Workspace overview", keys: "SUPER + TAB", request: "overview" },
    { id: "sidebar", group: "Open", label: "Sidebar", keys: "SUPER + N", request: "sidebar" },
    { id: "laptop", group: "Open", label: "Fans and performance", keys: "XF86Launch2", request: "sidebar laptop" },
    { id: "ai", group: "Open", label: "AI chat", keys: "SUPER + SHIFT + code:201", request: "ai" },
    { id: "settings", group: "Open", label: "Customize", keys: "SUPER + comma", request: "settings" },
    { id: "shortcuts", group: "Open", label: "List of all shortcuts", keys: "SUPER + slash", request: "shortcuts" },
    { id: "media", group: "Open", label: "Music player", keys: "", request: "media" },
    { id: "screenshot", group: "Screenshots", label: "Screenshot an area", keys: "Print", request: "screenshot region" },
    { id: "screenshot-screen", group: "Screenshots", label: "Screenshot the screen", keys: "SHIFT + Print", request: "screenshot screen" },
    { id: "wallpaper", group: "Look", label: "Wallpapers", keys: "SUPER + W", request: "wallpaper" },
    { id: "random-wallpaper", group: "Look", label: "Random wallpaper", keys: "SUPER + SHIFT + W", request: "wallpaper random" },
    { id: "theme", group: "Look", label: "Switch dark / light", keys: "", request: "theme toggle" },
    { id: "session", group: "Power", label: "Power menu", keys: "SUPER + ESCAPE", request: "session" },
    { id: "lock", group: "Power", label: "Lock", keys: "SUPER + L", request: "lock" },
    { id: "sleep", group: "Power", label: "Sleep", keys: "", request: "power sleep" },
    { id: "screen-off", group: "Power", label: "Turn the screen off", keys: "", request: "screen off", more: true },
    { id: "caffeine", group: "Power", label: "Keep awake", keys: "", request: "caffeine", more: true },
    { id: "hibernate", group: "Power", label: "Hibernate", keys: "", request: "power hibernate", more: true },
    { id: "logout", group: "Power", label: "Log out", keys: "", request: "power logout", more: true },
    { id: "reboot", group: "Power", label: "Restart", keys: "", request: "power reboot", more: true },
    { id: "poweroff", group: "Power", label: "Shut down", keys: "", request: "power poweroff", more: true },
]

const run = (command: string) => ({ purpose: `run ${command.trim()}`, lua: `hl.dsp.exec_cmd(${luaStr(command)})` })

const actions = ACTIONS.map(
    ({ id, group, label, keys, request, more }): Shortcut => ({
        id,
        group,
        label,
        more,
        ...run(`ags request ${request}`),
        fallback: keys,
        own: () => settings.shortcuts()[id],
        setOwn: (value) => {
            const { [id]: _, ...rest } = settings.shortcuts.peek()
            settings.shortcuts.set(value === undefined ? rest : { ...rest, [id]: value })
        },
    }),
)

/** A shortcut of the shell itself, by its id in ACTIONS. */
export const actionShortcut = (id: string) => actions.find((a) => a.id === id)!

// ---------------------------------------------------------------- your own commands, workspaces

const commandShortcut = ({ id, command }: { id: string; command: string }): Shortcut => ({
    id: `command:${id}`,
    group: "Programs",
    label: command,
    ...run(command),
    fallback: "",
    own: () => settings.commands().find((c) => c.id === id)?.keys || undefined,
    setOwn: (keys = "") => settings.commands.set(settings.commands.peek().map((c) => (c.id === id ? { ...c, keys } : c))),
})

/** Goes to a workspace ("3" or "special:magic"), or moves the focused window there. */
export function workspaceShortcut(ref: string, kind: "go" | "move"): Shortcut {
    const magic = ref.startsWith("special:")
    const title = workspaceTitle(ref, lookOf(ref))
    const name = !magic && title === `Workspace ${ref}` ? `workspace ${ref}` : title
    const target = magic ? luaStr(ref) : ref
    const prop = kind === "go" ? "key" : "moveKey"
    return {
        id: `${kind}:${ref}`,
        group: "Workspaces",
        label: kind === "move" ? `Move the window to ${name}` : magic ? `Open ${name}` : `Go to ${name}`,
        purpose: `${kind} ${ref}`,
        lua:
            kind === "move"
                ? `hl.dsp.window.move({ workspace = ${target} })`
                : magic
                  ? `hl.dsp.workspace.toggle_special(${luaStr(ref.slice("special:".length))})`
                  : `hl.dsp.focus({ workspace = ${target} })`,
        fallback: "",
        own: () => lookOf(ref)[prop] || undefined,
        setOwn: (keys) => setLook(ref, prop, keys || undefined),
    }
}

function workspaceShortcuts(): Shortcut[] {
    const both = (ref: string) => [workspaceShortcut(ref, "go"), workspaceShortcut(ref, "move")]
    const numbers = Array.from({ length: 10 }, (_, i) => String(i + 1))
    const more = Object.keys(settings.workspaces()).filter((id) => /^\d+$/.test(id) && !numbers.includes(id))
    return [
        ...[...numbers, ...more].flatMap(both).filter((s) => s.own() || entryOf(s)),
        ...settings.bar.specialWorkspaces().flatMap((w) => both(`special:${w.name}`)),
    ]
}

/** What the shell can bind itself */
const shellShortcuts = createComputed(() => [...actions, ...settings.commands().map(commandShortcut), ...workspaceShortcuts()])

// ---------------------------------------------------------------- everything together

/** The same shortcut in hyprland.lua, or null. */
function entryOf(s: Shortcut): HyprKey | null {
    return (hyprKeys() ?? []).find((k) => (s.entry ? k.id === s.entry : purposeOf(k) === s.purpose)) ?? null
}

const entryShortcut = (k: HyprKey): Shortcut => ({
    id: `hyprland:${k.id}`,
    group: keyGroup(k),
    label: describeKey(k),
    purpose: purposeOf(k),
    lua: "",
    fallback: "",
    own: () => undefined,
    setOwn: () => {},
    entry: k.id,
})

export const shortcuts = createComputed((): Shortcut[] => {
    const shell = shellShortcuts()
    const known = new Set(shell.map((s) => entryOf(s)?.id))
    return [...shell, ...(hyprKeys() ?? []).filter((k) => !known.has(k.id)).map(entryShortcut)]
})

/** What hyprland.lua already uses the default keys for. */
const blockedBy = (s: Shortcut) =>
    (s.fallback && hyprKeys()?.find((k) => k.now && canonical(k.now) === canonical(s.fallback))) || null

/** Keys that the shell has to bind for it, "" when there are none or hyprland.lua does it. */
function shellKeys(s: Shortcut): string {
    if (s.entry) return ""
    const own = s.own()
    if (own !== undefined) return own
    return entryOf(s) || blockedBy(s) ? "" : s.fallback
}

/** Its keys, "" for none. */
export const keysOf = (s: Shortcut) => shellKeys(s) || entryOf(s)?.now || ""

/** It has keys, but the shell uses them for something else. */
export const isReplaced = (s: Shortcut) => !shellKeys(s) && !!entryOf(s)?.taken

/** The keys to go back to after switching it off. */
export const defaultKeys = (s: Shortcut) => entryOf(s)?.keys ?? s.fallback

/** Without the options of a command, which can be long */
const shortName = (k: HyprKey) => describeKey(k).replace(/^(Run \S+) .*/s, "$1")

/** Why it has these keys, when that isn't obvious. */
export function noteOf(s: Shortcut): string {
    const entry = entryOf(s)
    if (entry && isReplaced(s)) {
        const user = shellUser(entry.now)
        return `Replaced by “${user?.label ?? "a shortcut of the shell"}”`
    }
    if (entry && !s.entry && !shellKeys(s)) return "From your hyprland.lua"
    const blocker = s.own() === undefined && !entry ? blockedBy(s) : null
    return blocker ? `${prettyKeys(s.fallback)} is “${shortName(blocker)}” in your hyprland.lua` : ""
}

const shellUser = (keys: string) => shellShortcuts().find((s) => canonical(shellKeys(s)) === canonical(keys))

const MOD_BITS: Record<string, number> = { SHIFT: 1, CTRL: 4, ALT: 8, SUPER: 64 }

/** What these keys are already used for, or null if they are free. */
export async function shortcutUser(keys: string): Promise<string | null> {
    const shell = shellUser(keys)
    if (shell) return `“${shell.label}”`
    const entry = hyprKeyUser(keys)
    if (entry) return `“${shortName(entry)}”`
    const wanted = canonical(keys)
    const all = await json<{ modmask: number; key: string; keycode: number; submap: string }[]>("binds")
    const taken = (all ?? []).some((b) => {
        const mods = MODS.filter((m) => b.modmask & MOD_BITS[m])
        return !b.submap && canonical([...mods, b.key || `code:${b.keycode}`].join(" + ")) === wanted
    })
    return taken ? "your Hyprland config" : null
}

/** Gives a shortcut other keys, "" for none, and takes them away from what had them. */
export async function setKeys(s: Shortcut, keys: string) {
    const entry = entryOf(s)
    if (keys) {
        for (const other of shellShortcuts()) if (canonical(shellKeys(other)) === canonical(keys)) other.setOwn("")
        if (entry) await releaseHyprKey(keys, entry.id)
    }
    if (!entry) return s.setOwn(keys)
    if (s.own() !== undefined) s.setOwn(undefined)
    await changeHyprKey(entry.id, keys)
}

// ---------------------------------------------------------------- recording new ones

const CAPTURE = "ags-capture"

/** Pauses all Hyprland shortcuts so the settings window can see the keys. */
export const pauseShortcuts = () =>
    evalLua(
        `if not ags_capture then ags_capture = true ` +
            `hl.define_submap("${CAPTURE}", function() hl.bind("CTRL + ALT + Escape", hl.dsp.submap("reset")) end) end ` +
            `hl.dispatch(hl.dsp.submap("${CAPTURE}"))`,
    )

export const resumeShortcuts = () =>
    evalLua(`if hl.get_current_submap() == "${CAPTURE}" then hl.dispatch(hl.dsp.submap("reset")) end`)

// ---------------------------------------------------------------- telling Hyprland

/** key -> line that is active in Hyprland right now */
let active = new Map<string, string>()

async function sync() {
    const next = new Map<string, string>()
    for (const s of shellShortcuts.peek()) {
        const keys = shellKeys(s)
        if (keys && parseKeys(keys)) next.set(keys, `bind(${luaStr(keys)}, ${s.lua})`)
    }
    const text = [
        "-- Generated by ags-shell. Change shortcuts in the Customize window instead of here.",
        "local function bind(keys, action)",
        "\tif ags_keys then",
        "\t\treturn ags_keys.own(keys, action)",
        "\tend",
        "\tpcall(hl.unbind, keys)",
        "\thl.bind(keys, action)",
        "end",
        "",
        ...next.values(),
        "",
    ].join("\n")
    if (text.trim() !== readText(FILE)) {
        ensureDir(`${HOME}/.config/hypr/ags`)
        writeText(FILE, text)
    }

    const lua: string[] = []
    for (const keys of active.keys()) if (!next.has(keys)) lua.push(`free(${luaStr(keys)})`)
    for (const [keys, line] of next) if (active.get(keys) !== line) lua.push(line)
    active = next
    if (!lua.length) return
    // Without before.lua, whatever hyprland.lua had on these keys is gone until the config is reloaded.
    await evalLua(
        `local free = ags_keys and ags_keys.free or function(k) pcall(hl.unbind, k) end ` +
            `local bind = ags_keys and ags_keys.own or function(k, a) pcall(hl.unbind, k) hl.bind(k, a) end ` +
            lua.join(" "),
    )
    loadHyprKeys() // which ones of hyprland.lua are replaced now
}

export async function initShortcuts() {
    resumeShortcuts() // in case the shell was stopped while recording one
    for (const l of (readText(FILE) ?? "").split("\n")) {
        const keys = l.match(/^bind\("([^"]+)"/)?.[1]
        if (keys) active.set(keys, l)
    }
    await loadHyprKeys()
    sync()
    const queue = debounce(150, sync)
    const { commands, workspaces, bar } = settings
    for (const o of [settings.shortcuts.get, commands.get, workspaces.get, bar.specialWorkspaces.get, hyprKeys]) o.subscribe(queue)
    // After saving hyprland.lua
    hypr.connect("config-reloaded", () => void loadHyprKeys())
}
