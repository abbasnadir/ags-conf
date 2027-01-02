// The layers of the look. For an option of a theme, the first of these that says something counts:
//
//   1. what you changed while the theme is in use, and didn't save yet (theme.unsaved)
//   2. the theme: what you saved in it, and then what came with it, see active-theme.ts
//   3. the value for all themes, in settings.json
//
// So picking a theme doesn't copy anything. Options that are the same in all themes only have the last one, see scopes.ts.
import { createComputed, createState } from "gnim"
import { allowed } from "../../../lib/files/allowed"
import { savedCommands } from "../../../settings/commands"
import { settings } from "../../../settings/options"
import { Group, groupOf, GroupId, GROUPS, isMixed, joined, LOOK_KEYS, partOf } from "../../../settings/scopes"
import { baseValue, baseValues, checkedValue, options, refreshLayer, same, setBaseValues, setLayer } from "../../../settings/store"
import { Changes, Look, Scope } from "../../../settings/types"
import { loadThemeFonts } from "../css/custom-css"
import { AnyTheme, checkedLook, COLORS, FROM_WALLPAPER, hasVersions, isFromWallpaper, Mode, themeLook, themeWithId, waitsForOk, WALLPAPER } from "./active-theme"
import { FolderTheme, folderThemes, isAllowed, themeChanges } from "./theme-folders"

const { selected, plain, unsaved, scopes, mode } = settings.theme
const STYLE = "theme.style"
const SCHEME = "theme.scheme"
type Section = keyof Changes
const SECTIONS: Section[] = ["look", "dark", "light"]

/** Where a group of options belongs */
export const scopeOf = ({ id, usual }: Group): Scope => scopes()[id] ?? usual
const isOfTheme = (group: Group | undefined): group is Group => !!group && (scopes.peek()[group.id] ?? group.usual) === "theme"

// ---------------------------------------------------------------- layers

/** The same as activeTheme, which may still be the one from before while the files of a theme change */
const themeNow = () => themeWithId(selected.peek())
/** What it says in this mode. Its files don't count while they are off. */
const lookNow = (mode: Mode) => themeLook(themeNow(), mode, !plain.peek())
const folderNow = () => themeNow().own ?? themeNow().changes

/** What the one from the wallpaper has no say in, so a new one counts at once and there is nothing to save */
const isFollowed = (theme: AnyTheme, key: string) => isFromWallpaper(theme) && (key === WALLPAPER || key === SCHEME)
/** Whether the theme in use decides this */
const isInTheme = (key: string) => isOfTheme(groupOf(key)) && !isFollowed(themeNow(), key)

let holding = 0

/** What the theme says now, and what you changed in it */
let theme: Look = {}
let changed: Look = {}
const changesIn = (mode: Mode, { look, [mode]: version }: Changes = unsaved.peek()) => checkedLook({ ...look, ...version })

const read = (key: string, usual: unknown) => {
    if (key === STYLE) return plain.peek() ? "" : theme[key]
    if (!isInTheme(key)) return undefined
    const value = key in changed ? changed[key] : theme[key]
    return value !== undefined && isMixed(key) ? joined(partOf(key, value, "look"), partOf(key, usual, "rest")) : value
}

/** The colors of dark themes don't fit light ones, so each has its own when the theme has both. */
function sectionFor(key: string): Section {
    const isApart = key === COLORS || (key === WALLPAPER && settings.wallpaper.perMode.peek())
    return isApart && hasVersions(themeNow()) ? mode.peek() : "look"
}

/** What an option has without your changes */
function beforeChanges(key: string, usual: unknown, look = theme) {
    const value = look[key] ?? usual
    return isMixed(key) ? partOf(key, value, "look") : value
}

function withChange(all: Changes, key: string, value: unknown, usual: unknown): Changes {
    const section = sectionFor(key)
    const without = (from: Look | undefined) => Object.fromEntries(Object.entries(from ?? {}).filter(([k]) => k !== key))
    const rest: Changes = { ...all, [section]: without(all[section]) }
    if (section === "look") for (const one of ["dark", "light"] as const) rest[one] = without(rest[one])
    // The other mode keeps what both had until now.
    else if (all.look && key in all.look) {
        const other = section === "dark" ? "light" : "dark"
        rest[other] = { [key]: all.look[key], ...rest[other] }
        rest.look = without(all.look)
    }
    if (!same(value, beforeChanges(key, usual))) rest[section] = { ...rest[section], [key]: value }
    return Object.fromEntries(SECTIONS.flatMap((s) => (Object.keys(rest[s] ?? {}).length ? [[s, rest[s]]] : [])))
}

function write(key: string, value: unknown, usual: unknown): unknown {
    const group = groupOf(key)
    if (!group) return value
    if (!isQuiet && !same(value, options.get(key)?.peek())) remember(key)
    if (!isInTheme(key)) return value
    const look = isMixed(key) ? partOf(key, value, "look") : value
    // No other option changes with it.
    holding++
    unsaved.set(withChange(unsaved.peek(), key, look, usual))
    holding--
    changed = changesIn(mode.peek())
    if (!isMixed(key)) return undefined
    const all = joined(partOf(key, usual, "look"), partOf(key, value, "rest"))
    return same(all, usual) ? undefined : all
}

/** Several changes that are seen at once */
function atOnce(change: () => void) {
    holding++
    try {
        change()
    } finally {
        holding--
        refresh()
    }
}

function refresh() {
    if (holding) return
    theme = lookNow(mode.peek())
    changed = changesIn(mode.peek())
    refreshLayer()
}

// ---------------------------------------------------------------- undo

type Before = { selected: string; plain: boolean; unsaved: Changes; scopes: Record<string, Scope>; base: Look; commands?: ReturnType<typeof savedCommands.peek> }
const [undoStack, setUndoStack] = createState<Before[]>([])
export const canUndo = undoStack((s) => s.length > 0)

let isQuiet = false
/** For changes that the shell makes by itself. Undo is only for yours. */
export function quietly(change: () => void) {
    isQuiet = true
    try {
        change()
    } finally {
        isQuiet = false
    }
}

let last = { what: "", time: 0 }
/** Moving a slider is one step, and so is everything that one click does. */
function remember(what: string, commands = false) {
    const time = Date.now()
    const isSameStep = time - last.time < 50 || (what === last.what && time - last.time < 1500)
    last = { what, time }
    if ((holding || isSameStep) && undoStack.peek().length) return
    const before: Before = { selected: selected.peek(), plain: plain.peek(), unsaved: unsaved.peek(), scopes: scopes.peek(), base: baseValues(LOOK_KEYS) }
    setUndoStack([...undoStack.peek(), commands ? { ...before, commands: savedCommands.peek() } : before].slice(-50))
}

const isOfItem = (place: string) => place.startsWith("item:")

export function undoLook() {
    const before = undoStack.peek().at(-1)
    if (!before) return false
    setUndoStack(undoStack.peek().slice(0, -1))
    last = { what: "", time: 0 }
    atOnce(() => {
        selected.set(before.selected)
        plain.set(before.plain)
        scopes.set(before.scopes)
        unsaved.set(before.unsaved)
        refreshAfterBase(before.base)
    })
    if (!before.commands) return true
    const items = (all: NonNullable<Before["commands"]>, wanted: boolean) => Object.entries(all).filter(([place]) => isOfItem(place) === wanted)
    savedCommands.set(Object.fromEntries([...items(savedCommands.peek(), false), ...items(before.commands, true)]))
    return true
}

/** The layers have to be the new ones already when the values below them change. */
function refreshAfterBase(base: Look) {
    theme = lookNow(mode.peek())
    changed = changesIn(mode.peek())
    setBaseValues(LOOK_KEYS, base)
}

const isIn = (id: string) => (before: Before) => themeWithId(before.selected).id === id
/** One that was deleted can't come back. */
export const forgetUndo = (id: string) => setUndoStack(undoStack.peek().filter((before) => !isIn(id)(before)))

// ---------------------------------------------------------------- your changes

/** A wallpaper that came by itself isn't a change of yours. */
const counts = (key: string, value: unknown) => key !== WALLPAPER || value !== settings.wallpaper.cameByItself()

/** Groups of options with changes that aren't saved */
export const changedGroups = createComputed(() => {
    const theme = themeWithId(selected())
    const changes = SECTIONS.flatMap((s) => Object.entries(unsaved()[s] ?? {}))
    const keys = changes.filter(([key, value]) => groupOf(key) && counts(key, value) && !isFollowed(theme, key)).map(([key]) => key)
    return GROUPS.filter((group) => scopeOf(group) === "theme" && group.keys.some((key) => keys.includes(key)))
})
export const hasChanges = changedGroups((all) => all.length > 0)

export const discardChanges = () =>
    atOnce(() => {
        rememberNow()
        unsaved.set({})
    })

function rememberNow(commands = false) {
    last = { what: "", time: 0 }
    const held = holding
    holding = 0
    remember("", commands)
    holding = held
}

/** What saving puts into the theme */
export function changesToSave(): Changes {
    const isWanted = ([key, value]: [string, unknown]) => isInTheme(key) && counts(key, value)
    const all = unsaved.peek()
    return Object.fromEntries(SECTIONS.map((s) => [s, Object.fromEntries(Object.entries(checkedLook(all[s] ?? {})).filter(isWanted))]))
}

/**
 * What a theme says about these options before they are saved in it. Undoing a step from before then still leads back to it, as a
 * change that isn't saved.
 */
function oldValues(saved: Changes): Changes {
    const looks = { dark: lookNow("dark"), light: lookNow("light") }
    const value = (key: string, look: Look) => beforeChanges(key, baseValue(key), look)
    const from = (section: Section, look: Look) => Object.fromEntries(Object.keys(saved[section] ?? {}).map((key) => [key, value(key, look)]))
    const old: Changes = { look: from("look", looks[mode.peek()]), dark: from("dark", looks.dark), light: from("light", looks.light) }
    if (saved.look && WALLPAPER in saved.look && !same(looks.dark[WALLPAPER], looks.light[WALLPAPER])) {
        delete old.look![WALLPAPER]
        for (const one of ["dark", "light"] as const) old[one] = { ...old[one], [WALLPAPER]: value(WALLPAPER, looks[one]) }
    }
    return old
}

let saving = false
/** While pictures move into the folder of a theme, they get another path and still look the same. */
export const isSaving = () => saving

/** Runs `save`, which puts these changes into the files of the theme in use. Changes that you make meanwhile stay unsaved. */
export async function whileSaving<T>(saved: Changes, save: () => Promise<T>): Promise<T> {
    const { id } = themeNow()
    const old = oldValues(saved)
    // What comes after saving is a step of its own.
    last = { what: "", time: 0 }
    saving = true
    const result = await save().finally(() => (saving = false))
    const isSaved = (s: Section, [key, value]: [string, unknown]) => saved[s] && key in saved[s] && same(saved[s][key], checkedValue(key, value))
    const withOld = (before: Changes): Changes => {
        const merged: Changes = Object.fromEntries(SECTIONS.map((s) => [s, { ...old[s], ...before[s] }]))
        for (const key of Object.keys(before.look ?? {})) for (const one of ["dark", "light"] as const) if (!(key in (before[one] ?? {}))) delete merged[one]![key]
        return merged
    }
    setUndoStack(undoStack.peek().map((before) => (isIn(id)(before) ? { ...before, unsaved: withOld(before.unsaved) } : before)))
    if (themeNow().id === id) {
        atOnce(() => unsaved.set(Object.fromEntries(SECTIONS.map((s) => [s, Object.fromEntries(Object.entries(unsaved.peek()[s] ?? {}).filter((e) => !isSaved(s, e)))]))))
    }
    return result
}

// ---------------------------------------------------------------- picking a theme

/**
 * Uses a theme. One without a wallpaper keeps the one that you see. Its styles, pictures and fonts only count when they are allowed, and `withCommands` is only for commands that the
 * user allowed.
 */
export function useTheme(id: string, withCommands = false) {
    atOnce(() => {
        rememberNow(withCommands)
        const wallpaper = settings.wallpaper.current.peek()
        const { own, changes } = themeWithId(id)
        const folder = own ?? changes
        if (folder && isAllowed(folder)) loadThemeFonts(folder)
        selected.set(id)
        plain.set(!!folder && waitsForOk(folder))
        unsaved.set({})
        theme = lookNow(mode.peek())
        changed = {}
        if (!(WALLPAPER in theme)) setBaseValues([WALLPAPER], { [WALLPAPER]: wallpaper })
    })
    if (withCommands) useCommands(folderNow())
}

/** Goes on with a copy of the theme in use. What you changed and didn't save comes along. */
export function useCopy(id: string) {
    const changes = unsaved.peek()
    atOnce(() => {
        useTheme(id)
        unsaved.set(changes)
    })
}

function useCommands(theme: FolderTheme | undefined) {
    const commands = Object.entries(theme?.commands ?? {}).filter(([place]) => isOfItem(place))
    if (commands.length) savedCommands.set({ ...savedCommands.peek(), ...Object.fromEntries(commands.map(([place, run]) => [place, { run }])) })
}

/** After the user has allowed what is in the theme that is in use already */
export function useRest(withCommands: boolean) {
    const folder = folderNow()
    if (folder && !isAllowed(folder)) return
    if (folder) loadThemeFonts(folder)
    if (withCommands) rememberNow(true)
    plain.set(false)
    if (withCommands) useCommands(folder)
}

/** Only the colors and the layout of the theme in use, until it is picked again */
export const withoutStyles = () => plain.set(true)

// ---------------------------------------------------------------- all themes

/** Makes a group the same in all themes, as it is now, or lets every theme have its own again. */
export function setScope(id: GroupId, scope: Scope) {
    const group = GROUPS.find((g) => g.id === id)!
    if ((scopes.peek()[id] ?? group.usual) === scope) return
    const now = Object.fromEntries(group.keys.map((key) => [key, options.get(key)!.peek()]))
    atOnce(() => {
        rememberNow()
        const { [id]: _, ...rest } = scopes.peek()
        scopes.set(scope === group.usual ? rest : { ...rest, [id]: scope })
        if (scope === "theme") return
        const without = (look: Look | undefined) => Object.fromEntries(Object.entries(look ?? {}).filter(([key]) => !group.keys.includes(key)))
        unsaved.set(Object.fromEntries(SECTIONS.map((s) => [s, without(unsaved.peek()[s])])))
        setBaseValues(group.keys, now)
    })
}

/** Uses these values for all themes, such as the bar layout of a theme that was added. */
export function useForAll(look: Look) {
    atOnce(() => {
        rememberNow()
        const known = checkedLook(look)
        setBaseValues(Object.keys(known), known)
    })
}

/** Everything that themes decide, back to how the shell comes */
export function resetLook() {
    atOnce(() => {
        rememberNow()
        const keys = GROUPS.filter((g) => g.usual === "theme").flatMap((g) => g.keys)
        selected.set(FROM_WALLPAPER)
        plain.set(false)
        scopes.set({})
        unsaved.set({})
        const rest = Object.fromEntries(keys.filter(isMixed).map((key) => [key, partOf(key, baseValue(key), "rest")]))
        setBaseValues(keys, rest)
    })
}

/** What the look is now, in one mode. This is what a new theme gets. */
export function lookIn(wanted: Mode): Look {
    const [inTheme, yours] = [lookNow(wanted), changesIn(wanted)]
    return Object.fromEntries(
        LOOK_KEYS.map((key) => {
            const own = isInTheme(key) ? (yours[key] ?? inTheme[key]) : undefined
            const value = own === undefined ? baseValue(key) : own
            return [key, isMixed(key) ? partOf(key, value, "look") : value]
        }),
    )
}

/** Has to run before anything is drawn, and after the folders of the themes were read. */
export function initThemeInUse() {
    theme = lookNow(mode.peek())
    changed = changesIn(mode.peek())
    setLayer({ read, write })
    for (const state of [selected.get, plain.get, unsaved.get, scopes.get, mode.get, folderThemes, themeChanges, allowed]) state.subscribe(refresh)
}
