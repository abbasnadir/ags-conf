// Custom CSS. Every style is a file with its own provider, which is only touched when that file or the theme changes.
// You can also edit them yourself. There are two kinds:
// - Those for all themes are in ~/.local/state/ags-shell/css. They are only yours and may use everything, see own-css.ts.
// - Those of one theme: the ready-made ones come with the shell. Yours, and what you add to those, are in folders, see theme-folders.ts. People get
//   themes from others, so safe-css.ts goes over them first. They may only use pictures of their theme, and wait until you allow them.
import { Gtk, Gdk } from "ags/gtk4"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import PangoCairo from "gi://PangoCairo"
import { createComputed, createState } from "gnim"
import { allowed } from "../../../lib/files/allowed"
import { FontFile, readOwnCss } from "../../../lib/css/own-css"
import { asking } from "../../../lib/questions"
import { gtkProblem, safeCss, singleColons, withoutUnknownVars } from "../../../lib/css/safe-css"
import { sharedPath, writeShared } from "../../../lib/files/shared-folder"
import { themeStyle } from "../../../lib/pictures/pictures"
import { folderOfActive } from "../themes/active-theme"
import { CACHE_DIR, debounce, ensureDir, exists, privateDir, readText, STATE_DIR, timeout, writeText } from "../../../lib/util"
import { deleteOtherWebFiles, otherWebFiles, WebFile, webFileChanges } from "../../../lib/css/web-files"
import { animated } from "../../../settings/animations"
import { settings } from "../../../settings/options"
import { notify } from "../../desktop/notifications"
import { CssPicture, picturesInCss, withSwaps } from "./css-pictures"
import { decorCss } from "../decor"
import { broughtFonts, installedFonts, isNewFont } from "../fonts/fonts"
import { checkLive, liveVar, samples, useLive, withoutMarks } from "./live-values"
import { OPTIONS_PRIORITY } from "../theme"
import { READY_THEMES } from "../themes/ready-themes"
import {
    canEdit,
    changeTheme,
    cssFile,
    cssLabel,
    FolderTheme,
    folderThemes,
    isAllowed,
    isChanges,
    loaderOf,
    STYLE,
    themeChanges,
    themeCss,
    themeFile,
    themeIn,
} from "../themes/theme-folders"
import { cssVars, fillVars } from "./stylesheet"
import { familiesNow, themesWithFonts } from "../themes/theme-fonts"

type StyleKind = "own" | "theme"
/**
 * "own/My clock.css", "theme/forest" for the style of a ready-made theme, "theme/themes/My theme/css/01 My clock.css", or
 * "theme/changes/forest/css/01 My clock.css" for what you added to a ready-made one
 */
export type StyleId = `${StyleKind}/${string}`

export const STYLE_DIR = `${STATE_DIR}/css`

const { enabled, own } = settings.css

export const kindOf = (id: StyleId) => id.slice(0, id.indexOf("/")) as StyleKind
const fileOf = (id: StyleId) => id.slice(id.indexOf("/") + 1)
const ownIds = () => own.peek().map((s): StyleId => `own/${s.file}`)

const MAX_SIZE = 5 * 1024 * 1024

function readOwn(file: string) {
    try {
        const info = Gio.File.new_for_path(`${STYLE_DIR}/${file}`).query_info("standard::type,standard::size", 0, null)
        return info.get_file_type() === Gio.FileType.REGULAR && info.get_size() <= MAX_SIZE ? readText(`${STYLE_DIR}/${file}`) : null
    } catch {
        return null
    }
}

function ownFiles() {
    if (!exists(STYLE_DIR)) return []
    const all = Gio.File.new_for_path(STYLE_DIR).enumerate_children("standard::name", 0, null)
    const files: string[] = []
    for (let info = all.next_file(null); info; info = all.next_file(null)) files.push(info.get_name())
    return files.sort()
}

function writeOwn(file: string, text: string) {
    privateDir(STATE_DIR)
    ensureDir(STYLE_DIR)
    return writeText(`${STYLE_DIR}/${file}`, text)
}

const texts = new Map<StyleId, string>()
/** Edited here, but not written yet */
const unsaved = new Set<StyleId>()
const loaded = new Map<StyleId, { provider: Gtk.CssProvider; css: string; priority: number; original: string }>()

/** GTK warns about this after the last line of a rule, but CSS doesn't need it there and the line works. */
const NO_PROBLEM = "Expected ';' at end of block"

const [problems, setProblems] = createState<Record<StyleId, string[]>>({})
/** What GTK didn't understand */
export { problems }

const [webFiles, setWebFiles] = createState<Record<StyleId, WebFile[]>>({})
/** What your own styles that are on use from the web, also when it isn't downloaded */
export { webFiles }

const [allWebFiles, setAllWebFiles] = createState<Record<StyleId, WebFile[]>>({})
/** The same for all of your own styles, also those that are off */
export { allWebFiles }

const [unusedWebFiles, setUnusedWebFiles] = createState<{ names: string[]; size: number }>({ names: [], size: 0 })
/** What was downloaded for an address that no style has anymore */
export { unusedWebFiles }

const [outsideEdit, setOutsideEdit] = createState<StyleId[]>([])
/** Those that another program has edited just now */
export { outsideEdit }

const LOCK_CLOCK = /\.lock-(clock|dial|marks|hour|minute|second|cap|time|date|text)(?![\w-])/
const [changesLockClock, setChangesLockClock] = createState(false)
/** Whether a style that is on is about the clock of the lock screen. Then the shell has to draw it, see windows/lock/LockClock.tsx. */
export { changesLockClock }

type DecorUse = { used: boolean; touch: boolean; css: string }
const [decor, setDecor] = createState<DecorUse>({ used: false, touch: false, css: "" }, { equals: (a, b) => a.used === b.used && a.css === b.css })
/** Whether styles that are on put something next to the bars and move it away from the mouse, see bar/Decor.tsx */
export { decor }

const [themePictures, setThemePictures] = createState<CssPicture[]>([], { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) })
/** Pictures that the styles of the theme draw, also those that were deleted or changed in Customize */
export { themePictures }

/** The styles that are on, as GTK gets them, the ones that win last */
export const stylesInUse = () =>
    [...loaded].sort(([, a], [, b]) => a.priority - b.priority).map(([name, { css }]) => ({ name, css: withoutMarks(css) }))

/** What the user calls it. Changes to a ready-made theme have its name. */
export const titleOf = (theme: FolderTheme) => (isChanges(theme) ? (READY_THEMES.find((t) => t.folder === theme.name)?.name ?? "From wallpaper") : theme.name)

/** The style that a theme is built on has the name of its theme. */
export function styleName(id: StyleId) {
    if (!isTheme(id)) return fileOf(id).replace(/\.css$/, "")
    const theme = folderFile(id)
    if (theme) return theme.file === STYLE ? titleOf(theme.theme) : cssLabel(theme.file)
    return READY_THEMES.find((t) => t.style === fileOf(id))?.name ?? cssLabel(fileOf(id))
}

/** Exists for some seconds after a style was loaded, and longer only when the shell didn't survive that. */
const TRYING = `${CACHE_DIR}/trying-css`
/** How many times in a row it didn't. Once can also be a PC that was switched off. */
let failed = Number(readText(TRYING)) || 0
/** Times of crashes, from system/run.sh. A style can also make the shell stop later than right after loading it. */
const CRASHES = `${CACHE_DIR}/crashes`
const MAX_CRASHES = 3
const crashedOften = () => (readText(CRASHES) ?? "").split("\n").filter((time) => Number(time) > Date.now() / 1000 - 3600).length >= MAX_CRASHES

const survived = debounce(10_000, () => {
    failed = 0
    GLib.unlink(TRYING)
})

function trying() {
    ensureDir(CACHE_DIR)
    writeText(TRYING, String(failed + 1))
    survived()
}

const loadedFonts = new Set<string>()

/** Fonts that were loaded stay until the shell stops. */
function loadFonts(fonts: FontFile[], onProblem: (text: string) => void) {
    installedFonts()
    const map = PangoCairo.FontMap.get_default()
    for (const { path, family } of fonts) {
        try {
            const listed = () => map.list_families().map((f) => f.get_name().toLowerCase())
            const before = new Set(listed())
            if (!loadedFonts.has(path)) map.add_font_file(path)
            loadedFonts.add(path)
            const names = listed()
            broughtFonts(names.filter((name) => !before.has(name)))
            if (family && !names.includes(family.toLowerCase())) onProblem(`This font isn't called “${family}”. Use the name that the font itself has`)
        } catch {
            onProblem(`The shell can't load your font “${family}”`)
        }
    }
}

/** What is on the screen already only changes to a new font when its style says something else than before. */
const withNewFonts = (css: string, fonts: FontFile[]) =>
    fonts.length
        ? css.replace(/((?<![\w-])font(?:-family)?\s*:\s*)([^;{}]+)/gi, (all, name, value: string) =>
              /^\s*(inherit|initial|unset)\s*$/i.test(value) ? all : `${name}${value.trimEnd()}, "loaded ${loadedFonts.size}"`,
          )
        : css

const THEME = "theme/"
const THEME_PRIORITY = Gtk.STYLE_PROVIDER_PRIORITY_USER + 1
const isTheme = (id: string) => id.startsWith(THEME)
const baseOf = (id: StyleId) => GLib.filename_to_uri(isTheme(id) ? themeStyle(fileOf(id)) : `${STYLE_DIR}/${fileOf(id)}`, null)

/** The styles in a folder, "theme/themes/<name>/<file>". The one that the theme is built on has no others below it. */
const isBase = (id: string) => isTheme(id) && !/^theme\/(themes|changes)\/[^/]+\/css\//.test(id)
function folderFile(id: string): { theme: FolderTheme; file: string } | null {
    const [, place, file] = id.match(/^theme\/((?:themes|changes)\/[^/]+)\/(.+)$/) ?? []
    const theme = file && themeIn(place)
    return theme ? { theme, file } : null
}
/** They may come from somebody else. */
const isStrict = (id: StyleId) => folderFile(id) !== null

/** The ones that a theme has, the ones that win last. Empty for ready-made themes that are only colors. */
export const stylesOf = (theme: FolderTheme | string): StyleId[] =>
    typeof theme !== "string"
        ? theme.css.map((file): StyleId => `theme/${theme.place}/${file}`)
        : theme
          ? [`theme/${theme}`]
          : []

/** The theme that a style belongs to, null for ready-made ones and for all themes */
export const themeOf = (id: StyleId) => folderFile(id)?.theme ?? null
export function isEditable(id: StyleId) {
    const theme = themeOf(id)
    return !isTheme(id) || (theme !== null && canEdit(theme))
}

/** Whether you can see a style right now */
export const isInUse = (id: StyleId) =>
    createComputed(() => {
        const [isOn, style, list] = [enabled(), settings.theme.style(), own()]
        allowed()
        folderThemes()
        themeChanges()
        folderOfActive()
        settings.theme.plain()
        if (!isTheme(id)) return isOn && !!list.find((s) => s.file === fileOf(id))?.on
        return themeStyles(style).includes(id)
    })

/** Times in ms follow the speed of the animations in Customize. Those in s stay as they are. */
const withSpeed = (css: string) => css.replace(/(?<![\w.])(\d+(?:\.\d+)?)ms\b/g, (_, ms) => `${animated(Number(ms)).peek()}ms`)

export function styleText(id: StyleId): string {
    if (!isTheme(id) || unsaved.has(id)) return texts.get(id) ?? ""
    const own = folderFile(id)
    return own ? themeCss(own.theme, own.file) : (readText(themeStyle(fileOf(id))) ?? "")
}

/** `files` gets the addresses of the pictures that a theme uses. */
function prepared(id: StyleId, onProblem: (text: string) => void, web: Record<StyleId, WebFile[]>, files: string[]) {
    const fill = (css: string) => fillVars(css, onProblem, liveVar)
    const text = withSpeed(styleText(id))
    const checked = (css: string) => checkLive(withoutUnknownVars(css, isStrict(id), (name) => liveVar(name) === `var(--${name})`), onProblem)
    const own = folderFile(id)
    const loader = own && loaderOf(own.theme, own.file)
    if (isStrict(id)) {
        const css = checked(singleColons(safeCss(fill(text), onProblem, loader?.load)))
        files.push(...(loader?.addresses ?? []))
        return css
    }
    const style = readOwnCss(text, baseOf(id), fill, onProblem)
    if (style.web.length) web[id] = style.web
    loadFonts(style.fonts, onProblem)
    return checked(withNewFonts(singleColons(style.css), style.fonts))
}

/** Collects what GTK doesn't understand. It only looks at lines with live values once they have one. */
function mistakes(css: string) {
    const list: string[] = []
    const provider = new Gtk.CssProvider()
    provider.connect("parsing-error", (_, section, e) => {
        if (e.message !== NO_PROBLEM) list.push(`Line ${section.get_start_location().lines + 1}: ${e.message}`)
    })
    provider.load_from_string(css)
    return list
}

function load(id: StyleId, priority: number, errors: Record<StyleId, string[]>, web: Record<StyleId, WebFile[]>) {
    const list: string[] = []
    const files: string[] = []
    const original = prepared(id, (problem) => list.push(problem), web, files)
    let css = isTheme(id) ? withSwaps(original, files) : original
    const display = Gdk.Display.get_default()!
    let entry = loaded.get(id)
    if (entry?.css === css && entry.priority === priority) {
        entry.original = original
        const all = [...list, ...(problems.peek()[id] ?? []).filter((p) => p.startsWith("Line "))]
        if (all.length) errors[id] = [...new Set(all)]
        return
    }
    const provider = entry?.provider ?? new Gtk.CssProvider()
    const refused = entry?.css !== css && css ? samples(css).reduce((found, one) => found || gtkProblem(one, isStrict(id), files), "") : ""
    if (refused) {
        list.push(refused)
        css = ""
    }
    if (entry?.css !== css) {
        list.push(...mistakes(samples(css)[0]))
        // They are in the list already, and GTK would write them into the log.
        const handler = provider.connect("parsing-error", () => {})
        provider.load_from_string(css)
        provider.disconnect(handler)
    } else if (problems.peek()[id]) {
        list.push(...problems.peek()[id])
    }
    if (list.length) errors[id] = [...new Set(list)]
    if (entry?.priority !== priority) {
        if (entry) Gtk.StyleContext.remove_provider_for_display(display, provider)
        Gtk.StyleContext.add_provider_for_display(display, provider, priority)
    }
    loaded.set(id, { provider, css, priority, original })
}

/** Those in folders can be switched off together with your styles, because they could hide everything. */
function themeStyles(style = settings.theme.style.peek()): StyleId[] {
    if (settings.theme.plain.peek()) return []
    const folder = folderOfActive.peek()
    const own = folder && enabled.peek() && isAllowed(folder) ? stylesOf(folder) : []
    // Yours can replace the one of a ready-made theme.
    return style && !style.includes("/") && !own.some(isBase) ? [...stylesOf(style), ...own] : own
}

const activeStyles = (): StyleId[] => [
    ...themeStyles(),
    ...(enabled.peek() ? own.peek().filter((s) => s.on).map((s): StyleId => `own/${s.file}`) : []),
]

let holding = 0
/** Several changes at once. Every reload costs time, and GTK keeps the memory when many come right after each other. */
function atOnce<T>(change: () => T): T {
    holding++
    try {
        return change()
    } finally {
        if (!--holding) apply()
    }
}

function apply() {
    if (holding) return
    const active = asking.peek() ? [] : activeStyles()
    for (const [id, { provider }] of loaded) {
        if (active.includes(id)) continue
        Gtk.StyleContext.remove_provider_for_display(Gdk.Display.get_default()!, provider)
        loaded.delete(id)
    }
    if (active.length) trying()
    const errors: Record<StyleId, string[]> = {}
    const web: Record<StyleId, WebFile[]> = {}
    // Above the shell's own style, in the order of the lists.
    active.forEach((id, i) => load(id, isBase(id) ? THEME_PRIORITY : OPTIONS_PRIORITY + 1 + i, errors, web))
    const css = [...loaded.values()].map((s) => s.css).join("\n")
    useLive(css)
    setThemePictures(picturesInCss([...loaded].filter(([id]) => isTheme(id)).map(([, s]) => s.original).join("\n")))
    setChangesLockClock(LOCK_CLOCK.test(css.replace(/\/\*[^]*?\*\//g, "")))
    const plain = `${css.replace(/\/\*[^]*?\*\//g, "")}\n${decorCss()}`
    const used = /\.decor(?![\w])/.test(plain)
    setDecor({ used, touch: used && /\.touched\b/.test(plain), css: used ? plain : "" })
    for (const id of Object.keys(errors).filter(isTheme)) console.error(`${id}:`, errors[id as StyleId].join("\n"))
    if (JSON.stringify(errors) !== JSON.stringify(problems.peek())) setProblems(errors)
    // The question about them is one of those that switch the styles off.
    if (!asking.peek() && JSON.stringify(web) !== JSON.stringify(webFiles.peek())) setWebFiles(web)
    const all = Object.fromEntries(ownIds().map((id) => [id, web[id] ?? (active.includes(id) ? [] : webFilesOf(id))]))
    if (JSON.stringify(all) !== JSON.stringify(allWebFiles.peek())) setAllWebFiles(all)
    const unused = otherWebFiles(usedAddresses())
    if (JSON.stringify(unused) !== JSON.stringify(unusedWebFiles.peek())) setUnusedWebFiles(unused)
}

function webFilesOf(id: StyleId) {
    const none = () => {}
    return readOwnCss(styleText(id), baseOf(id), (css) => fillVars(css, none, liveVar), none).web
}

/** `base` is the address that others in it start from, and `folder` the only place where its files can be, "" for everywhere. */
export type StyleSource = { id: StyleId; name: string; css: string; base: string; folder: string; isBase: boolean }

export function styleSource(id: StyleId): StyleSource {
    const theme = themeOf(id)
    const folder = theme ? (sharedPath(theme.place) ?? "/") : isTheme(id) ? GLib.path_get_dirname(themeStyle(fileOf(id))) : ""
    const base = theme ? GLib.filename_to_uri(`${folder}/${folderFile(id)!.file}`, null) : baseOf(id)
    return { id, name: styleName(id), css: styleText(id), base, folder, isBase: isBase(id) }
}

/** The styles that are on, to put them into a theme */
export const stylesToSave = (withYours: boolean) =>
    activeStyles()
        .filter((id) => withYours || isTheme(id))
        .map(styleSource)

/** Whether some of your styles for all themes are on */
export const hasOwnStyles = createComputed(() => enabled() && own().some((s) => s.on))

/** What the shell wouldn't use of a style in a theme */
export function themeProblems(theme: FolderTheme) {
    const list: string[] = []
    for (const id of stylesOf(theme)) {
        const files: string[] = []
        const css = prepared(id, (problem) => list.push(problem), {}, files)
        const refused = css && samples(css).reduce((found, one) => found || gtkProblem(one, true, files), "")
        if (refused) list.push(refused)
    }
    return [...new Set(list)]
}

/** Has to run before a text with one of these fonts is drawn. */
export function loadThemeFonts(theme: FolderTheme) {
    const fonts = theme.fonts.flatMap((file) => themeFile(theme, file) ?? []).filter((path) => loadedFonts.has(path) || isNewFont(familiesNow(path)))
    loadFonts(fonts.map((path) => ({ path, family: "" })), (problem) => console.warn(problem))
}

const usedAddresses = () =>
    Object.values(allWebFiles.peek())
        .flat()
        .map((f) => f.address)
export const deleteUnusedWebFiles = () => deleteOtherWebFiles(usedAddresses())

/** Changes the styles of a theme. When it's in use, the change shows at once. */
const changeStyles = (theme: FolderTheme, change: (folder: string) => void) => atOnce(() => changeTheme(theme.place, change))

function write(id: StyleId, text: string) {
    if (!isTheme(id)) return writeOwn(fileOf(id), text)
    const file = folderFile(id)
    let worked = false
    if (file) changeStyles(file.theme, () => (worked = writeShared(fileOf(id), text)))
    return worked || !file
}

function saveNow() {
    if (!unsaved.size) return
    atOnce(() => {
        for (const id of [...unsaved]) {
            // While it's still in the list, so that nothing reads the text from before.
            if (!write(id, texts.get(id) ?? "")) continue
            unsaved.delete(id)
            if (isTheme(id)) texts.delete(id)
        }
    })
}
const save = debounce(350, saveNow)
/** Never right away: a paste comes in hundreds of pieces. */
const saveSoon = debounce(30, saveNow)

/** `typing` false = it's finished, so there is nothing more to wait for */
export function setStyleText(id: StyleId, text: string, typing = true) {
    if (text === styleText(id) || !isEditable(id)) return
    texts.set(id, text)
    unsaved.add(id)
    if (typing) save()
    else saveSoon()
}

/** Picks up files that were added, removed or edited by another program. */
function readFiles() {
    const files = ownFiles().filter((name) => /^[^.].*\.css$/.test(name))
    const known = own.peek()
    const list = [
        ...known.filter((s) => files.includes(s.file) || unsaved.has(`own/${s.file}`)),
        ...files.filter((f) => !known.some((s) => s.file === f)).map((file) => ({ file, on: true })),
    ]
    const edited: StyleId[] = []
    for (const { file } of list) {
        const id: StyleId = `own/${file}`
        if (unsaved.has(id)) continue
        const text = readOwn(file) ?? ""
        if (text === texts.get(id)?.trim()) continue
        texts.set(id, text)
        edited.push(id)
    }
    if (JSON.stringify(list) !== JSON.stringify(known)) own.set(list)
    if (edited.length) setOutsideEdit(edited)
}

/** Adds a style for all themes. */
export function addStyle(name: string, css = ""): StyleId {
    const base = name.trim().replace(/[/\\]/g, "-").replace(/^\.+/, "") || "Style"
    let file = `${base}.css`
    for (let i = 2; exists(`${STYLE_DIR}/${file}`); i++) file = `${base} ${i}.css`
    const id: StyleId = `own/${file}`
    texts.set(id, css)
    writeOwn(file, css)
    own.set([...own.peek(), { file, on: true }])
    return id
}

const ordered = (theme: FolderTheme) => theme.css.filter((file) => file !== STYLE)

/** Adds a style to a theme with a folder. `fill` puts its pictures and fonts into the folder. Null when the theme can't be changed. */
export function addThemeStyle(theme: FolderTheme, name: string, css = "", fill = (_folder: string) => {}): StyleId | null {
    const numbers = ordered(theme).map((file) => Number(file.match(/^css\/(\d+) /)?.[1] ?? 0))
    const file = cssFile(Math.max(0, ordered(theme).length, ...numbers) + 1, name)
    const now = changeStyles(theme, (folder) => {
        fill(folder)
        ensureDir(`${folder}/css`)
        writeText(`${folder}/${file}`, css, false)
    })
    return now?.css.includes(file) ? `theme/${theme.place}/${file}` : null
}

/** A main style for a theme. In the folder with your changes to a ready-made one it starts out like the one there, and is used instead. */
export function addMainStyle(into: FolderTheme): StyleId | null {
    const css = (isChanges(into) && readText(themeStyle(into.name))) || ""
    const now = changeStyles(into, (folder) => void writeText(`${folder}/${STYLE}`, css, false))
    return now?.css.includes(STYLE) ? `theme/${into.place}/${STYLE}` : null
}

export function removeStyle(id: StyleId) {
    const trash = (path: string) => {
        try {
            Gio.File.new_for_path(path).trash(null)
        } catch {
            GLib.unlink(path)
        }
    }
    unsaved.delete(id)
    texts.delete(id)
    const file = folderFile(id)
    if (file) return void changeStyles(file.theme, (folder) => trash(`${folder}/${file.file}`))
    trash(`${STYLE_DIR}/${fileOf(id)}`)
    own.set(own.peek().filter((s) => s.file !== fileOf(id)))
}

function moved<T>(list: T[], from: number, by: -1 | 1) {
    const result = [...list]
    if (from < 0 || from + by < 0 || from + by >= list.length) return null
    ;[result[from], result[from + by]] = [result[from + by], result[from]]
    return result
}

export function moveStyle(id: StyleId, by: -1 | 1) {
    if (unsaved.size) saveNow()
    const file = folderFile(id)
    if (!file) {
        const list = moved(own.peek(), own.peek().findIndex((s) => s.file === fileOf(id)), by)
        return void (list && own.set(list))
    }
    const list = moved(ordered(file.theme), ordered(file.theme).indexOf(file.file), by)
    if (!list) return
    changeStyles(file.theme, (folder) => {
        // Two can have the same name with another number, so they get out of the way first.
        list.forEach((f, i) => GLib.rename(`${folder}/${f}`, `${folder}/css/.${i}`))
        list.forEach((f, i) => GLib.rename(`${folder}/css/.${i}`, `${folder}/${cssFile(i + 1, cssLabel(f))}`))
    })
}

export const setStyleOn = (id: StyleId, on: boolean) => own.set(own.peek().map((s) => (s.file === fileOf(id) ? { ...s, on } : s)))

let monitor: Gio.FileMonitor

/** Whether the files of a theme stay out although you allowed them */
function isOff() {
    const theme = folderOfActive.peek()
    return settings.theme.plain.peek() && (!theme || isAllowed(theme))
}

export function initCss() {
    const often = crashedOften()
    const isBroken = failed >= 2 || often
    if (isBroken) {
        failed = 0
        GLib.unlink(TRYING)
        GLib.unlink(CRASHES)
        const hadTheme = settings.theme.style.peek() !== "" || !!folderOfActive.peek()?.fonts.length
        if (enabled.peek() || hadTheme) {
            enabled.set(false)
            settings.theme.plain.set(true)
            const why = often ? `The shell stopped ${MAX_CRASHES} times within an hour, and one of your styles could be the reason.` : "The shell stopped twice right after loading your styles."
            const themeText = hadTheme ? " The pictures of your theme are off too, until you pick the theme again." : ""
            notify("Custom CSS is off", `${why} You can turn them on again in Customize > Themes.${themeText}`)
        }
    }
    privateDir(STATE_DIR)
    ensureDir(STYLE_DIR)
    readFiles()
    // Of all themes, because a font that you chose stays when you pick another theme.
    // Not after crashes, because a font can also be the reason.
    if (!isBroken && !isOff()) themesWithFonts().forEach(loadThemeFonts)
    apply()
    for (const state of [settings.theme.decor.get, settings.theme.swapped.get, settings.theme.style.get, settings.theme.plain.get, folderOfActive, allowed, enabled.get, own.get, cssVars, asking, webFileChanges]) state.subscribe(apply)
    monitor = Gio.File.new_for_path(STYLE_DIR).monitor_directory(Gio.FileMonitorFlags.NONE, null)
    monitor.connect("changed", debounce(250, () => (readFiles(), apply())))
    timeout(20_000, deleteUnusedWebFiles)
}
