// Sharing the keys of what the shell can do itself, as a copy in ~/.config/ags-shell/shortcuts.json. Your own ones are
// always those in ~/.local/state/ags-shell, and nothing from the copy of somebody else is used before you say so.
//
// Whose copy it is can't be in the folder, because people replace all of it with the one of somebody else. So
// allowed.json has what this PC wrote there last. Anything else in the file came from another place, and is never
// overwritten without asking.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createComputed, createState } from "gnim"
import { allow, allowed } from "../../lib/allowed"
import { parseJson } from "../../lib/own-file"
import { canonical, isEditing, prettyKeys } from "../../lib/keys"
import { linkAnswers, readShared, sharedPath, writeShared } from "../../lib/shared-folder"
import { debounce, exists } from "../../lib/util"
import { shortcutKeys } from "../../settings/schema"
import { answer, waiting } from "../../settings/store"
import { builtIn, keysOf, setKeys, Shortcut, undoable, usersOf, works } from "./shortcuts"

const NAME = "shortcuts.json"

type Keys = Record<string, string>

/** Always in the same order, and every key only once. The one for locking counts more than the others. */
function usable(data: unknown): Keys {
    const all = shortcutKeys(data) ?? {}
    const seen = new Set<string>()
    const result: Keys = {}
    for (const { id } of [...builtIn].sort((a, b) => Number(b.id === "lock") - Number(a.id === "lock"))) {
        const keys = all[id]
        if (!keys || seen.has(canonical(keys))) continue
        seen.add(canonical(keys))
        result[id] = keys
    }
    return result
}

const same = (a: Keys, b: Keys) => JSON.stringify(a) === JSON.stringify(b)
const readFile = () => usable((parseJson(readShared(NAME)) as { shortcuts?: unknown } | null | undefined)?.shortcuts)

/** Your keys as they are right now, also when hyprland.lua has them */
const ownKeys = createComputed(() => usable(Object.fromEntries(builtIn.filter(works).map((s) => [s.id, keysOf(s)]))))

export const sharing = allowed((a) => a.shortcuts?.on ?? false)
const known = () => allowed.peek().shortcuts?.keys ?? {}
const remember = (on: boolean, keys: Keys) => allow({ shortcuts: { on, keys } })

const [found, setFound] = createState<Keys>({})

type Change = { shortcut: Shortcut; keys: string }

/** What would be different with these keys. Without keys for something, yours stay. */
function changesOf(all: Keys): Change[] {
    return builtIn.flatMap((shortcut) => {
        const keys = all[shortcut.id]
        return keys && !usersOf(keys).some((s) => s.purpose === shortcut.purpose) ? [{ shortcut, keys }] : []
    })
}

/** One line for each change, and what loses its keys */
export function describeShortcuts(data: unknown): string[] {
    const changes = changesOf(usable(data))
    return changes.map(({ shortcut, keys }) => {
        const losers = usersOf(keys).filter((s) => !changes.some((c) => c.shortcut.id === s.id))
        const notes = [
            losers.length && `replaces ${losers.map((s) => `“${s.label}”`).join(" and ")}`,
            isEditing(keys) && "stops working in your programs",
        ].filter(Boolean)
        return `${shortcut.label}: ${prettyKeys(keys)}${notes.length ? ` (${notes.join(", ")})` : ""}`
    })
}

/** Uses them as if you had chosen each one yourself. */
export const takeShortcuts = (data: unknown) =>
    undoable("Shared shortcuts used", async () => {
        for (const { shortcut, keys } of changesOf(usable(data))) await setKeys(shortcut, keys)
    })

/** Shortcuts from somebody else that are different from yours, null when there are none */
export const otherShortcuts = createComputed(() => (changesOf(found()).length ? found() : null))
/** The same until you answered */
export const newShortcuts = createComputed(() => {
    const other = otherShortcuts()
    return other && !same(other, allowed().shortcuts?.keys ?? {}) ? other : null
})

/** Says that you decided about them. The file stays, because it can also be from another PC of yours. */
export const answerShortcuts = () => remember(false, found.peek())
export const askAgain = () => remember(false, {})

function write() {
    const keys = ownKeys.peek()
    const worked = writeShared(NAME, JSON.stringify({ shortcuts: keys }, null, 2))
    if (worked) remember(true, keys)
    return worked
}

/** Finds out whose copy it is, and brings yours up to date. */
function look() {
    const path = sharedPath(NAME)
    // The link has to be allowed first.
    if (path === null) return setFound({})
    const file = readFile()
    if (!sharing.peek()) return setFound(file)
    if (same(file, ownKeys.peek())) return same(file, known()) || remember(true, file)
    if (exists(path) && same(file, known())) return void write()
    // Deleted, or replaced by the one of somebody else
    remember(false, {})
    setFound(file)
}

function trash() {
    const path = sharedPath(NAME)
    if (!path || !exists(path)) return
    try {
        Gio.File.new_for_path(path).trash(null)
    } catch {
        GLib.unlink(path)
    }
}

/** False when it can't be saved. */
export function setSharing(on: boolean): boolean {
    look()
    if (on === sharing.peek()) return true
    if (on) {
        if (Object.keys(found.peek()).length) trash()
        if (!write()) return false
    } else {
        trash()
        remember(false, {})
    }
    setFound({})
    return true
}

let monitor: Gio.FileMonitor | null = null

function watch() {
    monitor?.cancel()
    const path = sharedPath(NAME)
    monitor = path ? Gio.File.new_for_path(path).monitor_file(Gio.FileMonitorFlags.WATCH_MOVES, null) : null
    monitor?.connect("changed", lookSoon)
}

const lookSoon = debounce(400, look)

/** Has to run after the shortcuts of hyprland.lua are there, because some of your keys can be from there. */
export function initSharedShortcuts() {
    look()
    watch()
    ownKeys.subscribe(() => sharing.peek() && lookSoon())
    linkAnswers.subscribe(() => (look(), watch()))
    // Older versions shared them in settings.json.
    if (waiting.peek().shortcuts && !describeShortcuts(waiting.peek().shortcuts).length) answer("shortcuts", false)
}
