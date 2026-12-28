// The commands you typed yourself: for a shortcut, a click on a bar item, or as the program for a job.
//
// They are kept apart from ~/.config/ags-shell with their keys, because people copy that folder from others. So nobody gets
// your commands, and yours stay when you use the settings of somebody else. Commands get in here when you type them in the
// Customize window, or allow one that was in the settings.json there.
import GLib from "gi://GLib"
import { createComputed, createState } from "gnim"
import { Check, keys, line, listOf, mapOf, matching, shape, text } from "../lib/check"
import { exists, privateDir, readText, STATE_DIR, writeText } from "../lib/util"
import { fileContent, Option, save as saveSettings, startsOver } from "./store"

/** `keys` is only for shortcuts, "" = none yet */
export type Command = { run: string; label?: string; keys?: string }
/** `place` is where it is used: "tool:terminal", "item:clock:middle" or "key:<id>" */
export type FoundCommand = Command & { place: string }
type Commands = Record<string, Command>

const FILE = `${STATE_DIR}/commands.json`

const run: Check<string> = (v) => (text(v)?.trim().slice(0, 4000) === text(v)?.trim() ? text(v)?.trim() || undefined : undefined)
const place = matching(/^(tool:\w{1,40}|item:\w{1,40}:(middle|right)|key:[\w-]{1,60})$/)
const allCommands = mapOf(place, shape<Command>({ run, label: line, keys }, ["run"]))
const foundCommands = listOf(shape<FoundCommand>({ place, run, label: line, keys }, ["place", "run"]))

function load(): { commands: Commands; found: FoundCommand[] } {
    const saved = readText(FILE)
    try {
        const { commands, found } = JSON.parse(saved ?? "{}")
        return { commands: allCommands(commands) ?? {}, found: foundCommands(found) ?? [] }
    } catch {
        console.error("commands.json is damaged, kept as commands.json.broken")
        GLib.rename(FILE, `${FILE}.broken`)
        return { commands: {}, found: [] }
    }
}

const start = load()
// Deleting the settings brings back the usual programs and clicks. Your shortcuts aren't settings, so they stay.
if (startsOver && exists(FILE)) {
    const isShortcut = ([at]: [string, unknown]) => at.startsWith("key:")
    const all = Object.entries(start.commands)
    if (!all.every(isShortcut)) writeText(`${FILE}.old`, readText(FILE) ?? "")
    start.commands = Object.fromEntries(all.filter(isShortcut))
    start.found = []
}

const [commands, setCommands] = createState(start.commands)
const [found, setFound] = createState(start.found)
/** Commands from an old or copied settings.json. They do nothing until they are allowed. */
export { found as foundCommands }

function save() {
    privateDir(STATE_DIR)
    return writeText(FILE, JSON.stringify({ commands: commands.peek(), found: found.peek() }, null, 2))
}

/** All of them by their place */
export const savedCommands = {
    get: commands,
    peek: () => commands.peek(),
    set(all: Commands) {
        setCommands(allCommands(all) ?? {})
        save()
    },
}

export const commandAt = (at: string): Command | undefined => commands()[at]

/** Without a command it is removed. */
export function setCommand(at: string, command: Command | null) {
    const { [at]: _, ...rest } = commands.peek()
    // One that was there already keeps its place in the list.
    savedCommands.set(command ? { ...commands.peek(), [at]: command } : rest)
}

/** For a text field, "" = none */
export function commandOption(at: string): Option<string> {
    const get = createComputed(() => commandAt(at)?.run ?? "")
    return Object.assign(() => get(), {
        get,
        peek: () => get.peek(),
        set: (value: string) => setCommand(at, value.trim() ? { run: value } : null),
    })
}

// ---------------------------------------------------------------- from older versions

const props = (v: unknown) => (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>

/** Older versions had the commands in settings.json, or only the keys of shortcuts. */
function collectOld() {
    const file = fileContent.peek()
    const old: unknown[] = []
    const oldKeys: Commands = {}
    for (const [id, run] of Object.entries(props(file["tools.custom"]))) old.push({ place: `tool:${id}`, run })
    for (const [id, item] of Object.entries(props(file["bar.items"]))) {
        for (const button of ["middle", "right"]) old.push({ place: `item:${id}:${button}`, run: props(item)[button] })
    }
    for (const c of Object.values(props(file["shortcuts.commands"]))) {
        const { id, command, label, keys: chosen } = props(c)
        const at = `key:${id}`
        old.push({ place: at, run: command, keys: chosen, ...(label ? { label } : {}) })
        const mine = commands.peek()[at]
        if (mine && mine.keys === undefined) oldKeys[at] = { ...mine, keys: keys(chosen) ?? "" }
    }
    if (Object.keys(oldKeys).length) savedCommands.set({ ...commands.peek(), ...oldKeys })
    const all = (foundCommands(old) ?? []).slice(0, 200)
    const fresh = all.filter((c) => commands.peek()[c.place]?.run !== c.run)
    // The file gets written without them.
    if (all.length || file["shortcuts.commands"]) saveSettings()
    if (!fresh.length) return
    const places = new Set(fresh.map((c) => c.place))
    setFound([...found.peek().filter((c) => !places.has(c.place)), ...fresh])
    save()
}
collectOld()
fileContent.subscribe(collectOld)

const drop = (c: FoundCommand) => setFound(found.peek().filter((x) => x !== c))

export function allowCommand(c: FoundCommand) {
    const { place, ...command } = c
    drop(c)
    setCommand(place, command)
}

export function dismissCommand(c: FoundCommand) {
    drop(c)
    save()
}
