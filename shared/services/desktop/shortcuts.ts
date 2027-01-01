// All keyboard shortcuts in one list: those of the shell, of the workspaces, your own commands, and
// everything in hyprland.lua.
//
// When hyprland.lua has a shortcut for something that the shell can do, that is the one shown and changed everywhere,
// instead of the default. When both use the same keys for different things, the shell wins, and the list says so. The
// file itself is never written, see hyprland-keys.ts and system/hyprland/before.lua.
//
// Everything that was changed is in shortcuts.json, and own commands with their keys in commands.ts. Both are compiled for Hyprland in
// hyprland-file.ts, so that shortcuts also work before the shell runs. Defaults only use keys that every
// keyboard has, and the volume and brightness keys.
import GLib from "gi://GLib"
import { createComputed, createState } from "gnim"
import { evalLua, hypr, json, lua } from "../../lib/hyprland"
import { canonical, MODS, prettyKeys } from "../../lib/keys"
import { currentTool, ownCommand, ToolId, toolInfo } from "../../lib/tools"
import { debounce } from "../../lib/util"
import { Command, savedCommands, setCommand } from "../../settings/commands"
import { settings } from "../../settings/options"
import { magicName, workspaceRef } from "../../settings/schema"
import { Option } from "../../settings/store"
import { Bind, codeOfDoes, compileBind, Does, loadedBinds, writeBinds } from "./hyprland-file"
import {
    changeHyprKey,
    codeOf,
    initHyprKeys,
    describeKey,
    HyprKey,
    hyprKeys,
    hyprKeyUser,
    hyprKeysSaved,
    keyGroup,
    loadHyprKeys,
    locks,
    purposeOf,
    releaseHyprKey,
    setHyprChanges,
    usedBy,
} from "./hyprland-keys"
import { notify } from "./notifications"
import { lookOf, setLook, workspaceTitle } from "./workspaces"

export const GROUPS = [
    "Open",
    "Screenshots",
    "Themes and wallpaper",
    "Power",
    "Your commands",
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
    /** null for those in hyprland.lua */
    does: Does | null
    /** keys it has when nobody chose any */
    fallback: string
    /** keys chosen in Customize, "" = none, undefined = never changed */
    own: () => string | undefined
    setOwn: (keys?: string) => void
    /** id of the one in hyprland.lua, for shortcuts that only exist there */
    entry?: string
    /** what it runs, for those that aren't built in */
    command?: string
    /** the command that the shell runs for it, and which program in Customize > System that is */
    program?: () => string
    tool?: ToolId
    /** seldom used, so not shown right away */
    more?: boolean
}

// ---------------------------------------------------------------- the shell

type Action = { id: string; group: Group; label: string; keys: string; request: string; more?: boolean; tool?: ToolId; program?: () => string; level?: boolean }

/** What a program of Customize > System runs */
function program(id: ToolId, vars: Record<string, string> = {}): string {
    settings.tools.selected()
    ownCommand(id)()
    const tool = currentTool(id)
    if (!tool) return `nothing installed for “${toolInfo(id).label}”`
    return tool.run.replace(/\{(\w+)\}/g, (all, name) => vars[name] ?? all)
}

const ACTIONS: Action[] = [
    { id: "launcher", group: "Open", label: "App launcher", keys: "SUPER + R", request: "launcher" },
    { id: "overview", group: "Open", label: "Workspace overview", keys: "SUPER + TAB", request: "overview" },
    { id: "sidebar", group: "Open", label: "Sidebar", keys: "SUPER + N", request: "sidebar" },
    { id: "laptop", group: "Open", label: "Fans and performance", keys: "", request: "sidebar laptop" },
    { id: "ai", group: "Open", label: "AI chat", keys: "", request: "ai" },
    { id: "settings", group: "Open", label: "Customize", keys: "SUPER + comma", request: "settings" },
    { id: "shortcuts", group: "Open", label: "List of all shortcuts", keys: "SUPER + slash", request: "shortcuts" },
    { id: "media", group: "Open", label: "Music player", keys: "", request: "media" },
    { id: "screenshot", group: "Screenshots", label: "Screenshot an area", keys: "Print", request: "screenshot region", tool: "screenshot", program: () => program("screenshot", { mode: "region" }) },
    { id: "screenshot-screen", group: "Screenshots", label: "Screenshot the screen", keys: "SHIFT + Print", request: "screenshot screen", tool: "screenshot", program: () => program("screenshot", { mode: "screen" }) },
    { id: "wallpaper", group: "Themes and wallpaper", label: "Wallpapers", keys: "SUPER + W", request: "wallpaper" },
    { id: "random-wallpaper", group: "Themes and wallpaper", label: "Random wallpaper", keys: "SUPER + SHIFT + W", request: "wallpaper random" },
    { id: "theme", group: "Themes and wallpaper", label: "Switch dark / light", keys: "", request: "theme toggle" },
    // `program` is what system/hyprland/shell.lua runs for these
    { id: "volume-up", group: "Sound and brightness", label: "Louder", keys: "XF86AudioRaiseVolume", request: "volume up", level: true, program: () => "wpctl set-volume -l 1.0 @DEFAULT_AUDIO_SINK@ 5%+ || pactl set-sink-volume @DEFAULT_SINK@ +5%" },
    { id: "volume-down", group: "Sound and brightness", label: "Quieter", keys: "XF86AudioLowerVolume", request: "volume down", level: true, program: () => "wpctl set-volume -l 1.0 @DEFAULT_AUDIO_SINK@ 5%- || pactl set-sink-volume @DEFAULT_SINK@ -5%" },
    { id: "mute", group: "Sound and brightness", label: "Mute", keys: "XF86AudioMute", request: "volume mute", level: true, program: () => "wpctl set-mute @DEFAULT_AUDIO_SINK@ toggle || pactl set-sink-mute @DEFAULT_SINK@ toggle" },
    { id: "mic-mute", group: "Sound and brightness", label: "Mute the microphone", keys: "XF86AudioMicMute", request: "mic mute", level: true, program: () => "wpctl set-mute @DEFAULT_AUDIO_SOURCE@ toggle || pactl set-source-mute @DEFAULT_SOURCE@ toggle" },
    { id: "brightness-up", group: "Sound and brightness", label: "Brighter", keys: "XF86MonBrightnessUp", request: "brightness up", level: true, program: () => "ags request brightness up || brightnessctl -q set 5%+ || light -A 5" },
    { id: "brightness-down", group: "Sound and brightness", label: "Darker", keys: "XF86MonBrightnessDown", request: "brightness down", level: true, program: () => "ags request brightness down || brightnessctl -q set 5%- || light -U 5" },
    { id: "session", group: "Power", label: "Power menu", keys: "SUPER + ESCAPE", request: "session" },
    { id: "lock", group: "Power", label: "Lock", keys: "SUPER + L", request: "lock", program: () => "hyprlock" },
    { id: "sleep", group: "Power", label: "Sleep", keys: "", request: "power sleep", tool: "power", program: () => program("power", { action: settings.power.sleep() }) },
    { id: "screen-off", group: "Power", label: "Turn the screen off", keys: "", request: "screen off", more: true },
    { id: "caffeine", group: "Power", label: "Keep awake", keys: "", request: "caffeine", more: true },
    { id: "hibernate", group: "Power", label: "Hibernate", keys: "", request: "power hibernate", more: true, tool: "power", program: () => program("power", { action: "hibernate" }) },
    { id: "logout", group: "Power", label: "Log out", keys: "", request: "power logout", more: true, tool: "logout", program: () => program("logout") },
    { id: "reboot", group: "Power", label: "Restart", keys: "", request: "power reboot", more: true, tool: "power", program: () => program("power", { action: "reboot" }) },
    { id: "poweroff", group: "Power", label: "Shut down", keys: "", request: "power poweroff", more: true, tool: "power", program: () => program("power", { action: "poweroff" }) },
]

/** What the shell can do itself, without workspaces and commands */
export const builtIn = ACTIONS.map(
    ({ id, group, label, keys, request, more, tool, program, level }): Shortcut => ({
        id,
        group,
        label,
        more,
        purpose: `run ags request ${request}`,
        does: { kind: level ? "level" : "request", arg: request },
        program,
        tool,
        fallback: keys,
        own: () => settings.shortcuts()[id],
        setOwn: (value) => {
            const { [id]: _, ...rest } = settings.shortcuts.peek()
            settings.shortcuts.set(value === undefined ? rest : { ...rest, [id]: value })
        },
    }),
)

/** A shortcut of the shell itself, by its id in ACTIONS. */
const actionShortcut = (id: string) => builtIn.find((a) => a.id === id)!

// ---------------------------------------------------------------- your own commands, workspaces

/** Words before the real program */
const WRAPPERS = /^(\w+=\S*|exec|env|nohup|sudo|pkexec|setsid( -f)?|uwsm(-app| app)( --)?|flatpak run)\s+(?=\S)/

/** For a command without a name: its program, and what that should do, such as "systemctl suspend" */
function nameOf(run: string): string {
    const text = run.trim()
    const rest = text.replace(WRAPPERS, "")
    if (rest !== text) return nameOf(rest)
    const [first, second = ""] = text.split(/\s+/)
    const program = first.split("/").at(-1) || first
    return /^[a-z][a-z-]+$/.test(second) ? `${program} ${second}` : program
}

/** `at` is "key:" and its id */
const commandShortcut = (at: string, { run, label }: Command): Shortcut => ({
    id: at.replace("key:", "command:"),
    group: "Your commands",
    label: label || nameOf(run),
    command: run,
    purpose: `run ${run}`,
    does: { kind: "run", arg: run },
    fallback: "",
    own: () => savedCommands.get()[at]?.keys || undefined,
    setOwn: (keys = "") => setCommand(at, { run, label, keys }),
})

const commandShortcuts = () =>
    Object.entries(savedCommands.get())
        .filter(([at]) => at.startsWith("key:"))
        .map(([at, command]) => commandShortcut(at, command))

/** Where a command that was typed in Customize is saved, null for all others */
const placeOf = (s: Shortcut) => (s.id.startsWith("command:") ? s.id.replace("command:", "key:") : null)

/** Goes to a workspace ("3", "name:mail" or "special:magic"), or moves the focused window there. */
export function workspaceShortcut(ref: string, kind: "go" | "move"): Shortcut {
    const magic = ref.startsWith("special:")
    const title = workspaceTitle(ref, lookOf(ref))
    const name = !magic && title === `Workspace ${ref}` ? `workspace ${ref}` : title
    const target = /^\d+$/.test(ref) ? Number(ref) : ref
    const prop = kind === "go" ? "key" : "moveKey"
    return {
        id: `${kind}:${ref}`,
        group: "Workspaces",
        label: kind === "move" ? `Move the window to ${name}` : magic ? `Open ${name}` : `Go to ${name}`,
        purpose: `${kind} ${ref}`,
        does:
            kind === "move"
                ? { kind, arg: target }
                : magic
                  ? { kind: "magic", arg: ref.slice("special:".length) }
                  : { kind, arg: target },
        fallback: "",
        own: () => lookOf(ref)[prop] || undefined,
        setOwn: (keys) => setLook(ref, prop, keys || undefined),
    }
}

const both = (ref: string) => [workspaceShortcut(ref, "go"), workspaceShortcut(ref, "move")]

/** Workspaces that have shortcuts already, the ten that keyboards have keys for, and the magic ones */
function workspaceShortcuts(): Shortcut[] {
    const numbers = Array.from({ length: 10 }, (_, i) => String(i + 1))
    const more = Object.keys(settings.workspaceKeys()).filter((id) => !numbers.includes(id))
    return [...numbers, ...more, ...settings.bar.specialWorkspaces().map((w) => `special:${w.name}`)].flatMap(both)
}

/** What the shell can bind itself */
const shellShortcuts = createComputed(() => [...builtIn, ...commandShortcuts(), ...workspaceShortcuts()])

// ---------------------------------------------------------------- everything together

const entries = createComputed(() => {
    const [byId, byPurpose] = [new Map<string, HyprKey>(), new Map<string, HyprKey>()]
    for (const k of [...(hyprKeys() ?? [])].reverse()) byId.set(k.id, k) && byPurpose.set(purposeOf(k), k)
    return { byId, byPurpose }
})

/** The same shortcut in hyprland.lua, or null. Your own commands always have their own keys. */
function entryOf(s: Shortcut): HyprKey | null {
    if (placeOf(s)) return null
    return (s.entry ? entries().byId.get(s.entry) : entries().byPurpose.get(s.purpose)) ?? null
}

const entryShortcut = (k: HyprKey): Shortcut => ({
    id: `hyprland:${k.id}`,
    group: keyGroup(k),
    label: !k.label && keyGroup(k) === "Your commands" ? describeKey(k).replace(/^Run (.*)/s, (_, run) => nameOf(run)) : describeKey(k),
    command: k.name.startsWith("exec") ? String(k.arg) : undefined,
    purpose: purposeOf(k),
    does: null,
    fallback: "",
    own: () => undefined,
    setOwn: () => {},
    entry: k.id,
})

export const shortcuts = createComputed((): Shortcut[] => {
    const shell = shellShortcuts()
    const known = new Set(shell.map((s) => entryOf(s)?.id))
    const others = (hyprKeys() ?? []).filter((k) => !known.has(k.id)).map((k) => {
        // The same as something built in, on more keys
        const same = purposeOf(k) && shell.find((s) => s.purpose === purposeOf(k))
        return same ? { ...entryShortcut(k), group: same.group, label: same.label, command: same.command } : entryShortcut(k)
    })
    return [...shell, ...others]
})

/** Keys that it has in the shell, also when hyprland.lua was given them */
const wantedKeys = (s: Shortcut) => (s.entry ? "" : (s.own() ?? (entryOf(s) ? "" : s.fallback)))

const givenAway = createComputed(() => new Set(settings.hyprKeysFirst().map(canonical)))

/** Lines of hyprland.lua that lock the PC with these keys. Settings from somebody else could have the same keys for something else. */
const locksWith = (keys: string, s: Shortcut) => (s.id === "lock" ? [] : usedBy(keys).filter((k) => locks(k) && purposeOf(k) !== s.purpose))

/** Those of its keys that hyprland.lua keeps, because it was given them in Customize or locks with them, or "" */
function givenKeys(s: Shortcut): string {
    const keys = wantedKeys(s)
    if (!keys || !usedBy(keys).length) return ""
    return givenAway().has(canonical(keys)) || (s.own() !== undefined && locksWith(keys, s).length) ? keys : ""
}

/** Keys that the shell has to bind for it, "" when there are none or hyprland.lua does it. */
const shellKeys = (s: Shortcut) => (givenKeys(s) ? "" : wantedKeys(s))

/** Its keys, "" for none. */
export const keysOf = (s: Shortcut) => shellKeys(s) || entryOf(s)?.now || ""

/** Has keys that do this right now. Those in hyprland.lua can be in use for something else. */
export const works = (s: Shortcut) => shellKeys(s) !== "" || (!!entryOf(s)?.now && !entryOf(s)!.taken)

/** What really runs */
export function runs(s: Shortcut): string {
    const entry = entryOf(s)
    // The keys in hyprland.lua run what is written there.
    if (entry && !shellKeys(s)) return codeOf(entry)
    if (s.command !== undefined) return s.command
    if (!s.does) return ""
    if (s.does.kind === "level") return s.program!()
    if (s.does.kind !== "request") return codeOfDoes(s.does)
    return [`ags request ${s.does.arg}`, s.program?.()].filter(Boolean).join("\n→ ")
}

/** Everything that works right now, by its keys */
const byKeys = createComputed(() => {
    const all = new Map<string, Shortcut[]>()
    for (const s of shortcuts()) if (works(s)) all.set(canonical(keysOf(s)), [...(all.get(canonical(keysOf(s))) ?? []), s])
    return all
})

/** Everything that these keys do right now */
export const usersOf = (keys: string) => byKeys().get(canonical(keys)) ?? []

/** Names of what else the same keys do. Hyprland runs all of them. */
export const twins = (s: Shortcut) =>
    (works(s) ? usersOf(keysOf(s)) : [])
        .filter((other) => other.id !== s.id && (!s.purpose || other.purpose !== s.purpose))
        .map((other) => other.label)

/** Without the options of a command, which can be long */
const shortName = (k: HyprKey) => describeKey(k).replace(/^(Run \S+) .*/s, "$1")

const shellUsers = createComputed(() => {
    const all = new Map<string, Shortcut>()
    for (const s of shellShortcuts()) {
        const keys = canonical(shellKeys(s))
        if (keys && !all.has(keys)) all.set(keys, s)
    }
    return all
})
const shellUser = (keys: string) => shellUsers().get(canonical(keys))
// They are asked for every shortcut, and only kept while somebody listens.
for (const list of [entries, givenAway, shellUsers, byKeys]) list.subscribe(() => {})

/** Workspaces that have a shortcut, also in hyprland.lua: numbers, and "name:" or "special:" with a name */
export const workspacesWithKeys = createComputed(() => {
    const refs = shortcuts()
        .filter(works)
        .flatMap((s) => s.purpose.match(/^(?:go|move) (.+)$/)?.[1] ?? [])
    return [...new Set(refs)].filter((ref) => (ref.startsWith("special:") ? magicName(ref.slice(8)) : workspaceRef(ref)) !== undefined)
})

/** Its keys that do something else, and what. `chosen` when that was decided in Customize. */
export function replacedBy(s: Shortcut): { keys: string; by: string; chosen: boolean } | null {
    const given = givenKeys(s)
    if (given) return { keys: given, by: describeKey(usedBy(given)[0]), chosen: true }
    const entry = entryOf(s)
    const by = entry?.now && !works(s) && shellUser(entry.now)
    return by ? { keys: entry.now, by: by.label, chosen: false } : null
}

/** Everything in hyprland.lua that doesn't work because the shell uses its keys */
export const replaced = createComputed(() => shortcuts().filter((s) => replacedBy(s)?.chosen === false))

let knownReplaced = new Set<string>()

/** After a change of hyprland.lua: somebody who just gave a shortcut keys has to know why they do something else. */
function tellReplaced() {
    const all = replaced.peek()
    for (const s of all) {
        const { keys, by } = replacedBy(s)!
        if (!knownReplaced.has(`${s.id} ${keys}`))
            notify(
                `${prettyKeys(keys)} is still “${by}”`,
                `“${s.label}” in your hyprland.lua uses the same keys. You can choose which one gets them in Customize > Shortcuts.`,
                "input-keyboard-symbolic",
            )
    }
    knownReplaced = new Set(all.map((s) => `${s.id} ${replacedBy(s)!.keys}`))
}

const { hyprKeysFirst } = settings

const notFirst = (keys: string) => hyprKeysFirst.peek().filter((k) => canonical(k) !== canonical(keys))

/** Gives a shortcut the keys that `replacedBy` says. When the line in hyprland.lua is gone, the shell uses them again. */
export async function useInstead(s: Shortcut) {
    const { keys, chosen } = replacedBy(s) ?? {}
    if (!keys) return
    hyprKeysFirst.set(chosen ? notFirst(keys) : [...notFirst(keys), keys])
    if (chosen) await stopLocking(keys, s)
}

/** Switches off what locks with these keys in hyprland.lua. Only for somebody who chose them for something else. */
async function stopLocking(keys: string, s: Shortcut) {
    for (const k of locksWith(keys, s)) await changeHyprKey(k.id, "")
}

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
    return taken ? "something in your Hyprland config" : null
}

/** Gives a shortcut other keys, "" for none, and takes them away from what had them. */
export async function setKeys(s: Shortcut, keys: string) {
    const entry = entryOf(s)
    if (keys) {
        hyprKeysFirst.set(notFirst(keys))
        for (const other of shellShortcuts()) if (canonical(shellKeys(other)) === canonical(keys)) other.setOwn("")
        if (entry) await releaseHyprKey(keys, entry.id)
        else await stopLocking(keys, s)
    }
    if (!entry) return s.setOwn(keys)
    if (s.own() !== undefined) s.setOwn(undefined)
    await changeHyprKey(entry.id, keys)
}

/** Whether it belongs in the list */
function isListed(s: Shortcut) {
    // Deleted commands from hyprland.lua are still in the file, but have no keys.
    if (s.group === "Your commands" || s.command !== undefined) return placeOf(s) !== null || !!entryOf(s)?.now
    return true
}

/** Everything in a group, except for what was replaced. What does the same on other keys is one item. */
export function listOfGroup(group: Group): Shortcut[][] {
    const items = new Map<string, Shortcut[]>()
    for (const s of shortcuts()) {
        if (s.group !== group || !isListed(s) || replacedBy(s)?.chosen === false) continue
        const at = JSON.stringify([s.label, s.purpose || runs(s)])
        items.set(at, [...(items.get(at) ?? []), s])
    }
    // A line of hyprland.lua that was switched off isn't needed while the same has other keys.
    return [...items.values()].map((all) => {
        const inUse = all.filter((s) => !s.entry || keysOf(s))
        return inUse.length ? inUse : all.slice(0, 1)
    })
}

/**
 * Saves a command with its name and keys, `s` is null for a new one. hyprland.lua is never written, so one from there is
 * switched off and becomes a command of the shell.
 */
export async function saveCommand(s: Shortcut | null, { label, run, keys }: { label: string; run: string; keys: string }) {
    label ||= nameOf(run)
    if (s?.entry && s.label === label && s.command === run) return void (await setKeys(s, keys))
    const entry = s && entryOf(s)
    if (entry?.now) await changeHyprKey(entry.id, "")
    const at = (s && placeOf(s)) ?? `key:${GLib.uuid_string_random().slice(0, 8)}`
    const command = { run, label, keys: "" }
    setCommand(at, command)
    if (keys) await setKeys(commandShortcut(at, command), keys)
}

// ---------------------------------------------------------------- deleting

/** Everything that was changed about shortcuts */
const stored = [settings.shortcuts, settings.hyprKeysFirst, settings.workspaceKeys, settings.bar.specialWorkspaces] as Option<unknown>[]

const [deleted, setDeleted] = createState<{ label: string; undo: () => void } | null>(null)
/** What was deleted last, to take it back */
export { deleted }

export function undoable<T>(label: string, change: () => T): T {
    const before = stored.map((o) => o.peek())
    const commandsBefore = savedCommands.peek()
    const hyprBefore = settings.hyprShortcuts.peek()
    const result = change()
    const undo = () => {
        savedCommands.set(commandsBefore)
        stored.forEach((o, i) => o.set(before[i]))
        setHyprChanges(hyprBefore)
        setDeleted(null)
    }
    setDeleted({ label, undo })
    return result
}

/** Deletes a command, or takes the keys away from what is built in. hyprland.lua keeps its line, but it does nothing anymore. */
export function deleteShortcut(s: Shortcut) {
    const at = placeOf(s)
    undoable(s.group === "Your commands" ? `“${s.label}” deleted` : `Keys of “${s.label}” removed`, () => {
        if (!at) return setKeys(s, "")
        setCommand(at, null)
    })
}

/** Back to hyprland.lua and the defaults. Your own commands and the ones of workspaces stay. */
export const resetShortcuts = () =>
    undoable("Changes to shortcuts undone", () => {
        settings.shortcuts.set({})
        hyprKeysFirst.set([])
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

/** keys -> line of the compiled file that is active in Hyprland right now */
let active = new Map<string, string>()

async function sync() {
    const next = new Map<string, Bind>()
    // The last one wins. Copied settings can have the same keys twice, and those for locking have to work.
    for (const s of [...shellShortcuts.peek(), actionShortcut("lock")]) {
        const keys = shellKeys(s)
        const bind = keys && s.does && compileBind(keys, s.does)
        if (bind) next.set(bind.keys, bind)
    }
    writeBinds([...next.values()])

    const code: string[] = []
    for (const keys of active.keys()) if (!next.has(keys)) code.push(`free(${lua(keys)})`)
    for (const [keys, bind] of next) if (active.get(keys) !== bind.line) code.push(bind.code)
    active = new Map([...next].map(([keys, bind]) => [keys, bind.line]))
    if (!code.length) return
    // Without before.lua, whatever hyprland.lua had on these keys is gone until the config is reloaded.
    await evalLua(
        `local free = ags_keys and ags_keys.free or function(k) pcall(hl.unbind, k) end ` +
            `local own = ags_keys and ags_keys.own or function(k, ...) pcall(hl.unbind, k) hl.bind(k, ...) end ` +
            `local function bind(k, a, o) if a then own(k, a, o) end end ` +
            code.join(" "),
    )
    loadHyprKeys() // which ones of hyprland.lua are replaced now
}

export async function initShortcuts() {
    resumeShortcuts() // in case the shell was stopped while recording one
    active = loadedBinds()
    await initHyprKeys()
    sync()
    knownReplaced = new Set(replaced.peek().map((s) => `${s.id} ${replacedBy(s)!.keys}`))
    const queue = debounce(150, sync)
    const { workspaces, workspaceKeys, bar } = settings
    for (const o of [settings.shortcuts.get, hyprKeysFirst.get, savedCommands.get, workspaces.get, workspaceKeys.get, bar.specialWorkspaces.get, hyprKeys]) o.subscribe(queue)
    // After saving hyprland.lua
    hypr.connect("config-reloaded", () => void hyprKeysSaved().then(tellReplaced))
}
