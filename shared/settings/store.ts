// Reads and saves ~/.config/ags-shell/settings.json. People copy that folder from others, so a value only gets in when it
// has the type that its option expects, and those in ask.ts wait for your OK when they aren't yours.
//
// All of the configuration is in that folder. Deleting it while the shell is stopped brings every default back.
//
// What the user would miss then has a file of its own in ~/.local/state/ags-shell, such as shortcuts.json. It is never
// shared, so nothing in there has to ask.
import GLib from "gi://GLib"
import { Accessor, createState, createComputed } from "gnim"
import { allow, allowed, IS_LOGIN, isUpdate } from "../lib/allowed"
import { Check, like } from "../lib/check"
import { addMistake, leftOut, parseJson, readOwn, writeOwn } from "../lib/own-file"
import { shortPath } from "../lib/pictures"
import { linkAnswers, readShared, sharedPath, writeShared } from "../lib/shared-folder"
import { CACHE_DIR, debounce, exists, STATE_DIR, writeText } from "../lib/util"
import { notify } from "../services/desktop/notifications"
import { ASKS, LOCKING, SITE, withPower } from "./ask"

const NAME = "settings.json"
/** The same as the last version that works, in case somebody damages the file */
const BACKUP = `${NAME}.bak`

type Values = Record<string, unknown>

const object: Check<Values> = (v) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Values) : undefined)

/** Older versions had the shortcuts of workspaces together with their looks. */
function withoutOldKeys(values: Values): Values {
    const looks = object(values.workspaces)
    if (!looks) return values
    const keys: Values = {}
    const workspaces = Object.fromEntries(
        Object.entries(looks).map(([ref, all]) => {
            const { key, moveKey, ...look } = object(all) ?? {}
            if (key || moveKey) keys[ref] = { key, moveKey }
            return [ref, object(all) ? look : all]
        }),
    )
    return Object.keys(keys).length ? { ...values, workspaces, "workspaces.keys": values["workspaces.keys"] ?? keys } : values
}

function parse(text: string | null): Values | null {
    const data = object(parseJson(text))
    return data ? withoutOldKeys(data) : null
}

let atStart: string | null = null
let damaged = false

function read(): Values {
    atStart = readShared(NAME)
    const data = parse(atStart)
    if (data && !IS_LOGIN && atStart !== readShared(BACKUP)) writeShared(BACKUP, atStart!)
    if (data || !atStart) return data ?? {}
    writeShared(`${NAME}.broken`, atStart)
    atStart = null
    damaged = true
    const before = parse(readShared(BACKUP))
    addMistake({ file: NAME, restored: before !== null })
    return before ?? {}
}

/** Whether a link has to be allowed first */
const isBlocked = () => sharedPath(NAME) === null
let blocked = isBlocked()

/** The settings were deleted, or there never were any */
export const startsOver = !blocked && !exists(sharedPath(NAME)!)
// The addresses of AI services aren't in there, so the answers about those stay.
if (startsOver && !isUpdate) allow({ settings: {}, links: {} })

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

/** Options that aren't in settings.json -> their own file */
const homes = new Map<string, string>()
/** What is in those files, null when there is none */
const ownFiles = new Map<string, Values | null>()
const unsaved = new Set<string>()

function ownValues(name: string) {
    if (!ownFiles.has(name)) ownFiles.set(name, readOwn(name, object) ?? null)
    return ownFiles.get(name)!
}

/** The chosen options of a file. Without a name it's those in settings.json. */
const content = (name?: string): Values =>
    Object.fromEntries([...options].filter(([key]) => homes.get(key) === name && chosen.has(key)).map(([key, option]) => [key, option.peek()]))

/** Options with the path of a file or folder, also inside of others */
const PATHS = ["image", "wallpaper.current", "wallpaper.directory", "lock.picture", "lock.face"]
const forFile = (key: string, value: unknown) => (typeof value === "string" && PATHS.includes(key) ? shortPath(value) : value)

let saveFailed = false
export const save = debounce(300, () => {
    if (IS_LOGIN) return
    // First, because settings.json forgets those of older versions.
    for (const name of [...unsaved]) {
        const values = content(name)
        if (!writeOwn(name, values)) return saved(false)
        ownFiles.set(name, values)
        unsaved.delete(name)
    }
    if (blocked) return
    // These had tasks and commands in them, which don't belong in there anymore.
    if (isUpdate && atStart) writeText(`${CACHE_DIR}/settings-before-update.json`, atStart)
    atStart = null
    const text = JSON.stringify({ ...content(), ...waiting.peek() }, forFile, 2)
    const worked = writeShared(NAME, text)
    if (worked) writeShared(BACKUP, text)
    saved(worked)
})

function saved(worked: boolean) {
    if (!worked && !saveFailed) notify("Your settings can't be saved", "Your disk may be full. Free up some space, or you will lose your latest changes when the shell stops.")
    saveFailed = !worked
}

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

/** Values in settings.json that can't be used */
let unusable: string[] = []
/** Older versions had commands there, see commands.ts */
const OLD_COMMANDS = /^bar\.items\.[^.]+\.(middle|right)$/
const unusableIn = (key: string, value: unknown, checked: unknown) => leftOut(value, checked, key).filter((name) => !OLD_COMMANDS.test(name))

/** The value in the file, or yours when that one has to wait. */
function startValue<T>(key: string, fallback: T, check: Check<T>): T {
    const checked = Object.hasOwn(file, key) ? check(file[key]) : undefined
    if (checked !== undefined) chosen.add(key)
    if (Object.hasOwn(file, key) && !isUpdate) unusable.push(...unusableIn(key, file[key], checked))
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

/** The same for an option with a file of its own. Older versions had it in settings.json too. */
function ownStartValue<T>(key: string, fallback: T, check: Check<T>, home: string): T {
    const own = ownValues(home)
    if (!own) {
        const value = startValue(key, fallback, check)
        if (chosen.has(key)) unsaved.add(home)
        return value
    }
    const checked = Object.hasOwn(own, key) ? check(own[key]) : undefined
    if (checked !== undefined) chosen.add(key)
    if (Object.hasOwn(own, key)) {
        const values = leftOut(own[key], checked, key)
        if (values.length) {
            writeText(`${STATE_DIR}/${home}.broken`, JSON.stringify(own, null, 2))
            addMistake({ file: home, values })
            unsaved.add(home)
        }
    }
    const value = checked ?? fallback
    // From the folder of somebody else, or still waiting
    const other = Object.hasOwn(file, key) ? check(file[key]) : undefined
    if (other !== undefined && !same(other, value) && ASKS[key]?.(other, value)) waitFor(key, other)
    return value
}

/** Text, numbers and switches are checked by the type of their default, anything else needs its own check. */
export function opt<T>(key: string, fallback: T, check: Check<T> = like(fallback), home?: string): Option<T> {
    if (home) homes.set(key, home)
    const start = () => (home ? ownStartValue(key, fallback, check, home) : startValue(key, fallback, check))
    const [get, setState] = createState<T>(start())
    const option = (() => get()) as Option<T>
    option.get = get
    option.peek = () => get.peek()
    option.set = (value: T) => {
        const checked = value === fallback ? value : check(value)
        if (checked === undefined) return console.warn(`"${key}" can't be set to this:`, value)
        setState(checked)
        chosen.add(key)
        if (home) unsaved.add(home)
        else if (ASKS[key]) remember(key, checked)
        // The other shortcuts can change while those for power still wait.
        if (key !== "shortcuts") stopWaiting(key)
        save()
    }
    options.set(key, option)
    defaults.set(key, fallback)
    checks.set(key, check)
    readAgain.push(() => setState(start()))
    return option
}

/** For options with a file of their own in ~/.local/state/ags-shell */
export const optIn =
    (home: string) =>
    <T>(key: string, fallback: T, check?: Check<T>) =>
        opt(key, fallback, check, home)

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
        const hasMoved = [...homes.keys()].some((key) => Object.hasOwn(file, key) && !(key in waiting.peek()))
        if (unusable.length) {
            if (atStart) writeShared(`${NAME}.broken`, atStart)
            addMistake({ file: NAME, values: unusable })
        }
        if (isUpdate || startsOver || damaged || oldPaths || hasMoved || unusable.length) save()
        unusable = []
    }
    if (!blocked) done()
    if (unsaved.size) save()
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
    const start = readOwn(name, check)
    const [get, setState] = createState<T>(start ?? fallback)
    return Object.assign(() => get(), {
        get,
        peek: () => get.peek(),
        set(value: T) {
            const checked = check(value)
            if (checked === undefined) return
            setState(checked)
            writeOwn(name, checked)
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
