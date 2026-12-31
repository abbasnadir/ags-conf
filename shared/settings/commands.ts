// The commands you typed yourself: for a shortcut, a click on a bar item, or as the program for a job.
//
// They are kept apart from ~/.config/ags-shell with their keys, because people copy that folder from others. So nobody gets
// your commands, and yours stay when you use the settings of somebody else. Commands get in here when you type them in the
// Customize window, or allow those of a theme.
import { createComputed, createState } from "gnim"
import { Check, keys, line, mapOf, matching, shape, text } from "../lib/check"
import { readOwn, writeOwn } from "../lib/own-file"
import { exists, readText, STATE_DIR, writeText } from "../lib/util"
import { Option, startsOver } from "./store"

/** `keys` is only for shortcuts, "" = none yet */
export type Command = { run: string; label?: string; keys?: string }
/** By where they are used: "tool:terminal", "item:clock:middle" or "key:<id>" */
type Commands = Record<string, Command>

const NAME = "commands.json"
const FILE = `${STATE_DIR}/${NAME}`

const run: Check<string> = (v) => (text(v)?.trim().slice(0, 4000) === text(v)?.trim() ? text(v)?.trim() || undefined : undefined)
const place = matching(/^(tool:\w{1,40}|item:\w{1,40}:(middle|right)|key:[\w-]{1,60})$/)
const allCommands = mapOf(place, shape<Command>({ run, label: line, keys }, ["run"]))

let start = readOwn(NAME, shape<{ commands?: Commands }>({ commands: allCommands }))?.commands ?? {}
// Deleting the settings brings back the usual programs and clicks. Your shortcuts aren't settings, so they stay.
if (startsOver && exists(FILE)) {
    const isShortcut = ([at]: [string, unknown]) => at.startsWith("key:")
    const all = Object.entries(start)
    if (!all.every(isShortcut)) writeText(`${FILE}.old`, readText(FILE) ?? "")
    start = Object.fromEntries(all.filter(isShortcut))
}

const [commands, setCommands] = createState(start)

/** All of them by their place */
export const savedCommands = {
    get: commands,
    peek: () => commands.peek(),
    set(all: Commands) {
        setCommands(allCommands(all) ?? {})
        writeOwn(NAME, { commands: commands.peek() })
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
