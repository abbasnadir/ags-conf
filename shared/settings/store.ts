// Reads and saves ~/.config/ags-shell/settings.json.
import GLib from "gi://GLib"
import { Accessor, createState, createComputed } from "gnim"
import { CONFIG_DIR, debounce, privateDir, readText, writeText } from "../lib/util"
import { notify } from "../services/desktop/notifications"

const FILE = `${CONFIG_DIR}/settings.json`

/** How it was when the shell started, in case the file gets damaged */
const BACKUP = `${FILE}.bak`

function parseSettings(text: string | null): Record<string, unknown> | null {
    try {
        const data = JSON.parse(text ?? "")
        return data && typeof data === "object" && !Array.isArray(data) ? data : null
    } catch {
        return null
    }
}

privateDir(CONFIG_DIR)
let atStart = readText(FILE)
let stored = parseSettings(atStart)
if (!stored) {
    if (atStart) {
        console.error("settings.json is damaged, kept as settings.json.broken")
        GLib.rename(FILE, `${FILE}.broken`)
    }
    atStart = null
    stored = parseSettings(readText(BACKUP)) ?? {}
}

let saveFailed = false
const save = debounce(300, () => {
    if (atStart) writeText(BACKUP, atStart)
    atStart = null
    const saved = writeText(FILE, JSON.stringify(stored, null, 2))
    if (!saved && !saveFailed) notify("Settings can't be saved", "The disk may be full. The last saved settings are kept.")
    saveFailed = !saved
})

export interface Option<T> {
    (): T
    get: Accessor<T>
    set(value: T): void
    peek(): T
}

/** Every option by its name in settings.json */
export const options = new Map<string, Option<any>>()

const defaults = new Map<string, unknown>()

/** Sets all options whose name starts with this back to their default. */
export function resetOptions(prefix: string) {
    for (const [key, option] of options) if (key.startsWith(prefix)) option.set(defaults.get(key))
}

export function opt<T>(key: string, fallback: T): Option<T> {
    const initial = key in stored! ? (stored![key] as T) : fallback
    const [get, setState] = createState<T>(initial)
    const option = (() => get()) as Option<T>
    option.get = get
    option.peek = () => get.peek()
    option.set = (value: T) => {
        setState(value)
        stored![key] = value
        save()
    }
    options.set(key, option)
    defaults.set(key, fallback)
    return option
}

type Entries = Record<string, Record<string, unknown> | undefined>

/**
 * One property of an entry in an object setting, e.g. the height of the top bar. Unset properties
 * read as `fallback`, which can be another option. Setting undefined goes back to the fallback.
 */
export function field<T>(map: Option<any>, key: string, prop: string, fallback: T | Option<T>): Option<T> {
    const base = () =>
        typeof fallback === "function" && "peek" in fallback ? (fallback as Option<T>)() : (fallback as T)
    const get = createComputed(() => ((map() as Entries)[key]?.[prop] ?? base()) as T)
    const option = (() => get()) as Option<T>
    option.get = get
    option.peek = () => get.peek()
    option.set = (value) => {
        const all = map.peek() as Entries
        map.set({ ...all, [key]: { ...all[key], [prop]: value } })
    }
    return option
}
