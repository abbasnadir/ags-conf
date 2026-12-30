// Reads and saves ~/.config/ags-shell/settings.json. People copy that folder from others, so a value only gets in when it
// has the type that its option expects, and those in ask.ts wait for your OK when they aren't yours.
//
// All of the configuration is in that folder. Deleting it while the shell is stopped brings every default back.
import GLib from "gi://GLib"
import { Accessor, createState, createComputed } from "gnim"
import { allow, allowed, IS_LOGIN, isUpdate } from "../lib/allowed"
import { Check, like } from "../lib/check"
import { shortPath } from "../lib/pictures"
import { linkAnswers, readShared, sharedPath, writeShared } from "../lib/shared-folder"
import { CACHE_DIR, debounce, exists, privateDir, readText, STATE_DIR, writeText } from "../lib/util"
import { notify } from "../services/desktop/notifications"
import { ASKS, LOCKING, SITE, withPower } from "./ask"

const NAME = "settings.json"
/** How it was when the shell started, in case the file gets damaged */
const BACKUP = `${NAME}.bak`

type Values = Record<string, unknown>

function parse(text: string | null): Values | null {
    try {
        const data = JSON.parse(text ?? "")
        // Fails for lists in lists in lists, thousands of them, which can be read but never saved again.
        JSON.stringify(data)
        return data && typeof data === "object" && !Array.isArray(data) ? data : null
    } catch {
        return null
    }
}

let atStart: string | null = null
let damaged = false

function read(): Values {
    atStart = readShared(NAME)
    const data = parse(atStart)
    if (data || !atStart) return data ?? {}
    console.error(`${NAME} is damaged, kept as ${NAME}.broken`)
    writeShared(`${NAME}.broken`, atStart)
    atStart = null
    damaged = true
    return parse(readShared(BACKUP)) ?? {}
}

/** Whether a link has to be allowed first */
const isBlocked = () => sharedPath(NAME) === null
let blocked = isBlocked()

/** The settings were deleted, or there never were any */
export const startsOver = !blocked && !exists(sharedPath(NAME)!)
if (startsOver && !isUpdate) allow({ settings: {}, servers: {}, links: {} })

let file = read()
const [fileContent, setFileContent] = createState(file)
/** The file as it was read, unchecked. Only for finding what older versions kept in there. */
export { fileContent }

const [waiting, setWaiting] = createState<Values>({})
/** Values in the file that wait for your OK, by the name of their option. They stay in there until then. */
export { waiting }

export interface Option<T> {
    (): T
    get: Accessor<T>
    set(value: T): void
    peek(): T
}

/** Every option by its name in settings.json */
export const options = new Map<string, Option<any>>()

const defaults = new Map<string, unknown>()
const checks = new Map<string, Check<unknown>>()
const readAgain: (() => void)[] = []
/** Options that are in the file. The others have their default, also when a new version changes that. */
const chosen = new Set<string>()

function content(): Values {
    const values: Values = {}
    for (const [key, option] of options) if (chosen.has(key)) values[key] = option.peek()
    const { shortcuts, ...rest } = waiting.peek()
    Object.assign(values, rest)
    if (shortcuts) values.shortcuts = withPower(options.get("shortcuts")!.peek(), shortcuts as {})
    return values
}

/** Options with the path of a file or folder, also inside of others */
const PATHS = ["image", "wallpaper.current", "wallpaper.directory", "lock.picture", "lock.face"]
const forFile = (key: string, value: unknown) => (typeof value === "string" && PATHS.includes(key) ? shortPath(value) : value)

let saveFailed = false
export const save = debounce(300, () => {
    if (blocked || IS_LOGIN) return
    if (isUpdate) {
        // These had tasks and commands in them, which don't belong in there anymore.
        if (atStart) writeText(`${CACHE_DIR}/settings-before-update.json`, atStart)
        const backup = sharedPath(BACKUP)
        if (backup) GLib.unlink(backup)
    } else if (atStart) writeShared(BACKUP, JSON.stringify(file, forFile, 2))
    atStart = null
    const saved = writeShared(NAME, JSON.stringify(content(), forFile, 2))
    if (!saved && !saveFailed) notify("Your settings can't be saved", "Your disk may be full. Free up some space, or you will lose your latest changes when the shell stops.")
    saveFailed = !saved
})

/** The value as its option would save it, undefined when it can't be used. */
export const checkedValue = (key: string, value: unknown) => checks.get(key)?.(value)

/** Sets all options whose name starts with this back to their default. */
export function resetOptions(prefix: string) {
    for (const [key, option] of options) if (key.startsWith(prefix)) option.set(defaults.get(key))
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const remember = (key: string, value: unknown) => allow({ settings: { ...allowed.peek().settings, [key]: value } })

export const waitFor = (key: string, value: unknown) => setWaiting({ ...waiting.peek(), [key]: value })

function stopWaiting(key: string) {
    if (!(key in waiting.peek())) return
    const { [key]: _, ...rest } = waiting.peek()
    setWaiting(rest)
}

/** The value in the file, or yours when that one has to wait. */
function startValue<T>(key: string, fallback: T, check: Check<T>): T {
    const checked = Object.hasOwn(file, key) ? check(file[key]) : undefined
    if (checked !== undefined) chosen.add(key)
    else if (Object.hasOwn(file, key)) console.warn(`${NAME}: "${key}" isn't usable, so the default is used`)
    const value = checked ?? fallback
    const asks = ASKS[key]
    if (!asks || blocked) return value

    if (isUpdate && key !== SITE) {
        if (checked !== undefined) remember(key, value)
        return value
    }
    const mine = check(allowed.peek().settings?.[key]) ?? fallback
    if (same(value, mine) || (same(value, fallback) && !LOCKING.includes(key)) || !asks(value, mine)) {
        // In use from now on, so changing it back has to ask too.
        if (LOCKING.includes(key) && checked !== undefined && !same(value, mine)) remember(key, value)
        return value
    }
    waitFor(key, value)
    return key === "shortcuts" ? (withPower(value as {}, mine as {}) as T) : mine
}

/** Text, numbers and switches are checked by the type of their default, anything else needs its own check. */
export function opt<T>(key: string, fallback: T, check: Check<T> = like(fallback)): Option<T> {
    const [get, setState] = createState<T>(startValue(key, fallback, check))
    const option = (() => get()) as Option<T>
    option.get = get
    option.peek = () => get.peek()
    option.set = (value: T) => {
        const checked = value === fallback ? value : check(value)
        if (checked === undefined) return console.warn(`"${key}" can't be set to this:`, value)
        setState(checked)
        chosen.add(key)
        if (ASKS[key]) remember(key, checked)
        // The other shortcuts can change while those for power still wait.
        if (key !== "shortcuts") stopWaiting(key)
        save()
    }
    options.set(key, option)
    defaults.set(key, fallback)
    checks.set(key, check)
    readAgain.push(() => setState(startValue(key, fallback, check)))
    return option
}

/** Uses a value that waits, or drops it. */
export function answer(key: string, use: boolean) {
    const value = waiting.peek()[key]
    const option = options.get(key)
    stopWaiting(key)
    if (!option) return save()
    const mine = option.peek()
    option.set(!use ? mine : key === "shortcuts" ? withPower(mine, value as {}) : value)
}

/** Has to run when all options are there. */
export function finishLoading() {
    const done = () => {
        if (!allowed.peek().settings) allow({ settings: {} })
        // Without the file, the next start would take it for deleted again.
        // Older versions saved paths with the name of the home folder, which are no use on another PC.
        const oldPaths = JSON.stringify(file, forFile) !== JSON.stringify(file)
        if (isUpdate || startsOver || damaged || oldPaths) save()
    }
    if (!blocked) done()
    linkAnswers.subscribe(() => {
        if (!blocked || isBlocked()) return
        blocked = false
        if (!exists(sharedPath(NAME)!)) return save()
        file = read()
        for (const again of readAgain) again()
        setFileContent(file)
        done()
    })
}

/** Something that isn't a setting but yours, so it has a file in ~/.local/state/ags-shell and is never shared. */
export function ownFile<T>(name: string, fallback: T, check: Check<T>): Option<T> {
    const path = `${STATE_DIR}/${name}`
    const text = readText(path)
    let start: T | undefined
    try {
        start = check(JSON.parse(text ?? ""))
    } catch {
        if (text) GLib.rename(path, `${path}.broken`)
    }
    const [get, setState] = createState<T>(start ?? fallback)
    return Object.assign(() => get(), {
        get,
        peek: () => get.peek(),
        set(value: T) {
            const checked = check(value)
            if (checked === undefined) return
            setState(checked)
            privateDir(STATE_DIR)
            writeText(path, JSON.stringify(checked, null, 2))
        },
    })
}

type Entries = Record<string, Record<string, unknown> | undefined>

/**
 * One property of an entry in an object setting, e.g. the height of the top bar. Unset properties
 * read as `fallback`, which can be another option. Setting undefined goes back to the fallback.
 */
export function field<T>(map: Option<any>, key: string, prop: string, fallback: T | Option<T>): Option<T> {
    const base = () =>
        typeof fallback === "function" && "peek" in fallback ? (fallback as Option<T>)() : (fallback as T)
    const kind = (value: unknown) => (Array.isArray(value) ? "list" : typeof value)
    const get = createComputed(() => {
        const [own, usual] = [(map() as Entries)[key]?.[prop], base()]
        return own !== undefined && kind(own) === kind(usual) ? (own as T) : usual
    })
    const option = (() => get()) as Option<T>
    option.get = get
    option.peek = () => get.peek()
    option.set = (value) => {
        const all = map.peek() as Entries
        map.set({ ...all, [key]: { ...all[key], [prop]: value } })
    }
    return option
}
