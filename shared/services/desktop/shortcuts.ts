// All keyboard shortcuts in one list: those of the shell, of the workspaces, your own commands, and
// everything in hyprland.lua.
//
// hyprland.lua comes first. When it has a shortcut for something, that is the one shown and changed
// everywhere, and a default of the shell is only used when nothing there does the same or uses the
// same keys. The file itself is never written, see hyprland-keys.ts and system/before.lua.
//
// Everything that was changed is in settings.json. The files next to hyprland.lua are written from it, so that
// shortcuts also work before the shell runs. Defaults only use keys that every keyboard has.
import GLib from "gi://GLib"
import { createComputed, createState } from "gnim"
import { evalLua, hypr, json, luaStr } from "../../lib/hyprland"
import { canonical, MODS, parseKeys } from "../../lib/keys"
import { debounce, ensureDir, HYPR_DIR, readText, writeText } from "../../lib/util"
import { settings } from "../../settings/options"
import { Option } from "../../settings/store"
import {
    changeHyprKey,
    initHyprKeys,
    describeKey,
    HyprKey,
    hyprKeys,
    hyprKeyUser,
    keyGroup,
    loadHyprKeys,
    purposeOf,
    releaseHyprKey,
    setHyprChanges,
} from "./hyprland-keys"
import { lookOf, setLook, workspaceTitle } from "./workspaces"

const FILE = `${HYPR_DIR}/binds.lua`

export const GROUPS = [
    "Open",
    "Screenshots",
    "Personalization",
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
    { id: "laptop", group: "Open", label: "Fans and performance", keys: "", request: "sidebar laptop" },
    { id: "ai", group: "Open", label: "AI chat", keys: "", request: "ai" },
    { id: "settings", group: "Open", label: "Customize", keys: "SUPER + comma", request: "settings" },
    { id: "shortcuts", group: "Open", label: "List of all shortcuts", keys: "SUPER + slash", request: "shortcuts" },
    { id: "media", group: "Open", label: "Music player", keys: "", request: "media" },
    { id: "screenshot", group: "Screenshots", label: "Screenshot an area", keys: "Print", request: "screenshot region" },
    { id: "screenshot-screen", group: "Screenshots", label: "Screenshot the screen", keys: "SHIFT + Print", request: "screenshot screen" },
    { id: "wallpaper", group: "Personalization", label: "Wallpapers", keys: "SUPER + W", request: "wallpaper" },
    { id: "random-wallpaper", group: "Personalization", label: "Random wallpaper", keys: "SUPER + SHIFT + W", request: "wallpaper random" },
    { id: "theme", group: "Personalization", label: "Switch dark / light", keys: "", request: "theme toggle" },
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

type Command = { id: string; command: string; keys: string; label?: string }

const commandShortcut = ({ id, command, label }: Command): Shortcut => ({
    id: `command:${id}`,
    group: "Programs",
    label: label ?? `Run ${command}`,
    ...run(command),
    fallback: "",
    own: () => settings.commands().find((c) => c.id === id)?.keys || undefined,
    setOwn: (keys = "") => settings.commands.set(settings.commands.peek().map((c) => (c.id === id ? { ...c, keys } : c))),
})

/** Adds a command of your own, still without keys. */
export function addCommand(command: string, label?: string): Shortcut {
    const added = { id: GLib.uuid_string_random().slice(0, 8), command, keys: "", label }
    settings.commands.set([...settings.commands.peek(), added])
    return commandShortcut(added)
}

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

const both = (ref: string) => [workspaceShortcut(ref, "go"), workspaceShortcut(ref, "move")]

/** Workspaces that have shortcuts already, the ten that keyboards have keys for, and the magic ones */
function workspaceShortcuts(): Shortcut[] {
    const numbers = Array.from({ length: 10 }, (_, i) => String(i + 1))
    const more = Object.keys(settings.workspaces()).filter((id) => /^\d+$/.test(id) && !numbers.includes(id))
    return [...numbers, ...more, ...settings.bar.specialWorkspaces().map((w) => `special:${w.name}`)].flatMap(both)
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

/** Has keys that do this right now. Those in hyprland.lua can be in use for something else. */
export const works = (s: Shortcut) => shellKeys(s) !== "" || (!!entryOf(s)?.now && !entryOf(s)!.taken)

/** Without the options of a command, which can be long */
const shortName = (k: HyprKey) => describeKey(k).replace(/^(Run \S+) .*/s, "$1")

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

// ---------------------------------------------------------------- deleting

/** Everything that was changed about shortcuts */
const stored = [settings.shortcuts, settings.commands, settings.workspaces, settings.bar.specialWorkspaces] as Option<unknown>[]

const [deleted, setDeleted] = createState<{ label: string; undo: () => void } | null>(null)
/** What was deleted last, to take it back */
export { deleted }

function undoable(label: string, change: () => unknown) {
    const before = stored.map((o) => o.peek())
    const hyprBefore = settings.hyprShortcuts.peek()
    change()
    const undo = () => {
        stored.forEach((o, i) => o.set(before[i]))
        setHyprChanges(hyprBefore)
        setDeleted(null)
    }
    setDeleted({ label, undo })
}

/** Takes a shortcut out of the list. One from hyprland.lua stays in the file, but does nothing anymore. */
export function deleteShortcut(s: Shortcut) {
    const command = s.id.match(/^command:(.*)/)?.[1]
    undoable(`“${s.label}” deleted`, () =>
        command ? settings.commands.set(settings.commands.peek().filter((c) => c.id !== command)) : setKeys(s, ""),
    )
}

/** Back to hyprland.lua and the defaults. Your own commands and the ones of workspaces stay. */
export const resetShortcuts = () =>
    undoable("Changes to shortcuts undone", () => {
        settings.shortcuts.set({})
        setHyprChanges({})
    })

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
        ensureDir(HYPR_DIR)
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
    await initHyprKeys()
    sync()
    const queue = debounce(150, sync)
    const { commands, workspaces, bar } = settings
    for (const o of [settings.shortcuts.get, commands.get, workspaces.get, bar.specialWorkspaces.get, hyprKeys]) o.subscribe(queue)
    // After saving hyprland.lua
    hypr.connect("config-reloaded", () => void loadHyprKeys())
}
