// Custom CSS. Every style is a file with its own provider, which is only touched when that file or the theme changes.
// You can also edit them yourself. There are three kinds:
// - Your own ones are in ~/.local/state/ags-shell/css and may use everything, see own-css.ts.
// - Those of themes: the ready-made ones come with the shell, and yours are in their folders, see theme-folders.ts. All others win
//   over them. In themes from others they may only use pictures in the same folder, and wait until you allow them.
// - Shared ones are in ~/.config/ags-shell/css, which people copy from others, so safe-css.ts goes over them first.
import { Gtk, Gdk } from "ags/gtk4"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import PangoCairo from "gi://PangoCairo"
import { createState } from "gnim"
import { allowed } from "../../lib/allowed"
import { FontFile, readOwnCss } from "../../lib/own-css"
import { asking } from "../../lib/questions"
import { gtkProblem, safeCss, singleColons, withoutUnknownVars } from "../../lib/safe-css"
import { linkAnswers, readShared, sharedFiles, sharedPath, writeShared } from "../../lib/shared-folder"
import { themeStyle } from "../../lib/pictures"
import { CACHE_DIR, CONFIG_DIR, debounce, ensureDir, exists, privateDir, readText, STATE_DIR, timeout, writeText } from "../../lib/util"
import { deleteOtherWebFiles, otherWebFiles, WebFile, webFileChanges } from "../../lib/web-files"
import { animated } from "../../settings/animations"
import { settings } from "../../settings/options"
import { OwnStyle } from "../../settings/schema"
import { Option } from "../../settings/store"
import { notify } from "../desktop/notifications"
import { checkLive, liveVar, samples, useLive, withoutMarks } from "./live-values"
import { OPTIONS_PRIORITY } from "./theme"
import { FolderTheme, folderThemes, isAllowed, loaderOf, STYLE, styleOf, themeCss, themeFont, themeOfStyle } from "./theme-folders"
import { cssVars, fillVars } from "./stylesheet"

export type StyleKind = "own" | "shared"
/** The folder and the file, such as "own/My clock.css" */
export type StyleId = `${StyleKind}/${string}`

export const STYLE_DIRS: Record<StyleKind, string> = { own: `${STATE_DIR}/css`, shared: `${CONFIG_DIR}/css` }
/** The shared ones first, because yours win over them. */
const KINDS: StyleKind[] = ["shared", "own"]

const { enabled, own, styles } = settings.css
export const LISTS: Record<StyleKind, Option<OwnStyle[]>> = { own, shared: styles }

export const kindOf = (id: StyleId) => id.slice(0, id.indexOf("/")) as StyleKind
export const fileOf = (id: StyleId) => id.slice(id.indexOf("/") + 1)
const idsOf = (kind: StyleKind) => LISTS[kind].peek().map((s): StyleId => `${kind}/${s.file}`)

const MAX_SIZE = 5 * 1024 * 1024

function readOwn(file: string) {
    try {
        const info = Gio.File.new_for_path(`${STYLE_DIRS.own}/${file}`).query_info("standard::type,standard::size", 0, null)
        return info.get_file_type() === Gio.FileType.REGULAR && info.get_size() <= MAX_SIZE ? readText(`${STYLE_DIRS.own}/${file}`) : null
    } catch {
        return null
    }
}

function ownFiles() {
    if (!exists(STYLE_DIRS.own)) return []
    const all = Gio.File.new_for_path(STYLE_DIRS.own).enumerate_children("standard::name", 0, null)
    const files: string[] = []
    for (let info = all.next_file(null); info; info = all.next_file(null)) files.push(info.get_name())
    return files.sort()
}

function writeOwn(file: string, text: string) {
    privateDir(STATE_DIR)
    ensureDir(STYLE_DIRS.own)
    return writeText(`${STYLE_DIRS.own}/${file}`, text)
}

const read = (id: StyleId) => (kindOf(id) === "own" ? readOwn(fileOf(id)) : readShared(`css/${fileOf(id)}`))
const write = (id: StyleId, text: string) => (kindOf(id) === "own" ? writeOwn(fileOf(id), text) : writeShared(`css/${fileOf(id)}`, text))

const texts = new Map<StyleId, string>()
/** Edited here, but not written yet */
const unsaved = new Set<StyleId>()
const loaded = new Map<StyleId, { provider: Gtk.CssProvider; css: string; priority: number }>()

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

const [outsideEdit, setOutsideEdit] = createState<{ id: StyleId | "" }>({ id: "" })
/** Changes when a file was edited by another program */
export { outsideEdit }

const LOCK_CLOCK = /\.lock-(clock|dial|marks|hour|minute|second|cap|time|date|text)(?![\w-])/
const [changesLockClock, setChangesLockClock] = createState(false)
/** Whether a style that is on is about the clock of the lock screen. Then the shell has to draw it, see windows/lock/LockClock.tsx. */
export { changesLockClock }

type DecorUse = { used: boolean; touch: boolean; css: string }
const [decor, setDecor] = createState<DecorUse>({ used: false, touch: false, css: "" }, { equals: (a, b) => a.used === b.used && a.css === b.css })
/** Whether styles that are on put something next to the bars and move it away from the mouse, see bar/Decor.tsx */
export { decor }

/** The styles that are on, as GTK gets them, the ones that win last */
export const stylesInUse = () =>
    [...loaded].sort(([, a], [, b]) => a.priority - b.priority).map(([name, { css }]) => ({ name, css: withoutMarks(css) }))

export const styleName = (id: StyleId) => fileOf(id).replace(/\.css$/, "")
export const styleText = (id: StyleId) => texts.get(id) ?? ""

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
    const map = PangoCairo.FontMap.get_default()
    for (const { path, family } of fonts) {
        try {
            if (!loadedFonts.has(path)) map.add_font_file(path)
            loadedFonts.add(path)
            const names = map.list_families().map((f) => f.get_name().toLowerCase())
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
const baseOf = (id: StyleId) => GLib.filename_to_uri(isTheme(id) ? themeStyle(fileOf(id)) : `${STYLE_DIRS.own}/${fileOf(id)}`, null)

/** The styles of your own themes, "theme/themes/<name>/<file>". The one that the theme is built on has no others below it. */
const isBase = (id: string) => isTheme(id) && !/\/css\/[^/]*$/.test(id)
function folderFile(id: string): { theme: FolderTheme; file: string } | null {
    const [, style, file] = id.match(/^theme\/(themes\/[^/]+)\/(.+)$/) ?? []
    const theme = file && themeOfStyle(style)
    return theme ? { theme, file } : null
}
/** Everything in them is checked like in shared styles, because they may come from somebody else. */
const isStrict = (id: StyleId) => kindOf(id) === "shared" || folderFile(id) !== null

/** Themes follow the speed of the animations in Customize. Other styles decide themselves. */
const withSpeed = (css: string) => css.replace(/\b(\d+)ms\b/g, (_, ms) => `${animated(Number(ms)).peek()}ms`)

function textOf(id: StyleId) {
    if (!isTheme(id)) return texts.get(id) ?? ""
    const own = folderFile(id)
    return own ? themeCss(own.theme, own.file) : (readText(themeStyle(fileOf(id))) ?? "")
}

/** `files` gets the addresses of the pictures that a theme uses. */
function prepared(id: StyleId, onProblem: (text: string) => void, web: Record<StyleId, WebFile[]>, files: string[]) {
    const fill = (css: string) => fillVars(css, onProblem, liveVar)
    const text = isBase(id) ? withSpeed(textOf(id)) : textOf(id)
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
    let css = prepared(id, (problem) => list.push(problem), web, files)
    const display = Gdk.Display.get_default()!
    let entry = loaded.get(id)
    if (entry?.css === css && entry.priority === priority) {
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
    loaded.set(id, { provider, css, priority })
}

/** Those of your own themes can be switched off together with your styles, because they could hide everything. */
function themeStyles(): StyleId[] {
    const style = settings.theme.style.peek()
    if (!style.includes("/")) return style ? [`${THEME}${style}` as StyleId] : []
    const theme = themeOfStyle(style)
    return theme && enabled.peek() && isAllowed(theme) ? theme.css.map((file) => `${THEME}${styleOf(theme)}/${file}` as StyleId) : []
}

const activeStyles = (): StyleId[] => [
    ...themeStyles(),
    ...(enabled.peek() ? KINDS.flatMap((kind) => LISTS[kind].peek().filter((s) => s.on).map((s): StyleId => `${kind}/${s.file}`)) : []),
]

function apply() {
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
    setChangesLockClock(LOCK_CLOCK.test(css.replace(/\/\*[^]*?\*\//g, "")))
    const plain = css.replace(/\/\*[^]*?\*\//g, "")
    const used = /\.decor(?![\w])/.test(plain)
    setDecor({ used, touch: used && /\.touched\b/.test(plain), css: used ? plain : "" })
    for (const id of Object.keys(errors).filter(isTheme)) console.error(`${id}:`, errors[id as StyleId].join("\n"))
    if (JSON.stringify(errors) !== JSON.stringify(problems.peek())) setProblems(errors)
    // The question about them is one of those that switch the styles off.
    if (!asking.peek() && JSON.stringify(web) !== JSON.stringify(webFiles.peek())) setWebFiles(web)
    const all = Object.fromEntries(idsOf("own").map((id) => [id, web[id] ?? (active.includes(id) ? [] : webFilesOf(id))]))
    if (JSON.stringify(all) !== JSON.stringify(allWebFiles.peek())) setAllWebFiles(all)
    const unused = otherWebFiles(usedAddresses())
    if (JSON.stringify(unused) !== JSON.stringify(unusedWebFiles.peek())) setUnusedWebFiles(unused)
}

function webFilesOf(id: StyleId) {
    const none = () => {}
    return readOwnCss(styleText(id), baseOf(id), (css) => fillVars(css, none, liveVar), none).web
}

export type StyleSource = { id: string; name: string; css: string; base: string; isBase: boolean }
/** The styles that are on, to put them into a theme. `base` is the address that others in them start from. */
export const stylesToSave = () =>
    activeStyles().map((id): StyleSource => {
        const own = folderFile(id)
        const base = own ? GLib.filename_to_uri(sharedPath(id.slice(THEME.length)) ?? "/", null) : baseOf(id)
        return { id, name: own?.file === STYLE ? "" : GLib.path_get_basename(fileOf(id)).replace(/\.css$/, ""), css: textOf(id), base, isBase: isBase(id) }
    })
/** Shared ones that aren't on, for themes from older versions */
export const sharedStyle = (file: string): StyleSource => ({ id: `shared/${file}`, name: file.replace(/\.css$/, ""), css: readShared(`css/${file}`) ?? "", base: "file:///", isBase: false })

/** What the shell wouldn't use of a style in a theme */
export function themeProblems(theme: FolderTheme) {
    const list: string[] = []
    for (const file of theme.css) {
        const id = `${THEME}${styleOf(theme)}/${file}` as StyleId
        const files: string[] = []
        const css = prepared(id, (problem) => list.push(problem), {}, files)
        const refused = css && samples(css).reduce((found, one) => found || gtkProblem(one, true, files), "")
        if (refused) list.push(refused)
    }
    return [...new Set(list)]
}

/** Has to run before a text with one of these fonts is drawn. */
export function loadThemeFonts(theme: FolderTheme) {
    const fonts = theme.fonts.flatMap((file) => themeFont(theme, file) ?? [])
    loadFonts(fonts.map((path) => ({ path, family: "" })), (problem) => console.warn(problem))
}

/** Every one of your styles is switched off, because a theme brings its own copies. Returns whether one was on. */
export function switchStylesOff() {
    const wereOn = KINDS.some((kind) => LISTS[kind].peek().some((s) => s.on))
    for (const kind of KINDS) if (LISTS[kind].peek().some((s) => s.on)) LISTS[kind].set(LISTS[kind].peek().map((s) => ({ ...s, on: false })))
    return wereOn
}

const usedAddresses = () =>
    Object.values(allWebFiles.peek())
        .flat()
        .map((f) => f.address)
export const deleteUnusedWebFiles = () => deleteOtherWebFiles(usedAddresses())

function saveNow() {
    for (const id of unsaved) if (write(id, texts.get(id) ?? "")) unsaved.delete(id)
    apply()
}
const save = debounce(350, saveNow)

/** `typing` false = it's finished, so there is nothing to wait for */
export function setStyleText(id: StyleId, text: string, typing = true) {
    if (text === texts.get(id)) return
    texts.set(id, text)
    unsaved.add(id)
    if (typing) save()
    else saveNow()
}

/** Picks up files that were added, removed or edited by another program. */
function readFiles(kind: StyleKind) {
    // The link has to be allowed first.
    if (kind === "shared" && sharedPath("css") === null) return
    const all = kind === "own" ? ownFiles() : (sharedFiles("css") ?? [])
    const files = all.filter((name) => /^[^.].*\.css$/.test(name))
    const known = LISTS[kind].peek()
    const list = [
        ...known.filter((s) => files.includes(s.file) || unsaved.has(`${kind}/${s.file}`)),
        ...files.filter((f) => !known.some((s) => s.file === f)).map((file) => ({ file, on: true })),
    ]
    let edited: StyleId | "" = ""
    for (const { file } of list) {
        const id: StyleId = `${kind}/${file}`
        if (unsaved.has(id)) continue
        const text = read(id) ?? ""
        if (text === texts.get(id)?.trim()) continue
        texts.set(id, text)
        edited = id
    }
    if (JSON.stringify(list) !== JSON.stringify(known)) LISTS[kind].set(list)
    if (edited) setOutsideEdit({ id: edited })
}

function add(kind: StyleKind, name: string, css: string, on: boolean): StyleId {
    const base = name.trim().replace(/[/\\]/g, "-").replace(/^\.+/, "") || "Style"
    let file = `${base}.css`
    for (let i = 2; exists(`${STYLE_DIRS[kind]}/${file}`); i++) file = `${base} ${i}.css`
    const id: StyleId = `${kind}/${file}`
    texts.set(id, css)
    write(id, css)
    LISTS[kind].set([...LISTS[kind].peek(), { file, on }])
    return id
}

export const addStyle = (name: string, css = "") => add("own", name, css, true)

const copyOf = (id: StyleId): StyleId | null => {
    const file = own.peek().find((s) => s.file === fileOf(id))?.shared
    return file && styles.peek().some((s) => s.file === file) ? `shared/${file}` : null
}

export const isShared = (id: StyleId) => copyOf(id) !== null

/** Puts a copy of your style where it comes along when you share your setup. It's off, because you already use yours. */
export function shareStyle(id: StyleId): { updated: boolean } {
    const text = styleText(id)
    const copy = copyOf(id)
    if (copy) {
        setStyleText(copy, text)
        setOutsideEdit({ id: copy })
        return { updated: true }
    }
    const file = fileOf(add("shared", styleName(id), text, false))
    own.set(own.peek().map((s) => (s.file === fileOf(id) ? { ...s, shared: file } : s)))
    return { updated: false }
}

/** What of a style others don't get, because shared ones can't use it */
export function onlyForYou(id: StyleId): string[] {
    const text = styleText(id).replace(/\/\*[^]*?\*\//g, "")
    return [
        /@import\b/i.test(text) && "imports",
        /@font-face\b/i.test(text) && "fonts",
        /url\(\s*["']?https?:/i.test(text) && "pictures from the web",
        /url\(\s*["']?(?!https?:|data:|resource:)/i.test(text) && "files from this PC",
    ].filter((t): t is string => !!t)
}

/** Copies a shared style to your own ones, and uses that one instead. */
export function takeStyle(id: StyleId): StyleId {
    const wasOn = styles.peek().find((s) => s.file === fileOf(id))?.on ?? false
    setStyleOn(id, false)
    return add("own", styleName(id), styleText(id), wasOn)
}

export function removeStyle(id: StyleId) {
    unsaved.delete(id)
    const kind = kindOf(id)
    const path = kind === "own" ? `${STYLE_DIRS.own}/${fileOf(id)}` : sharedPath(`css/${fileOf(id)}`)
    try {
        if (path) Gio.File.new_for_path(path).trash(null)
    } catch {
        GLib.unlink(path!)
    }
    texts.delete(id)
    LISTS[kind].set(LISTS[kind].peek().filter((s) => s.file !== fileOf(id)))
}

export function moveStyle(id: StyleId, by: -1 | 1) {
    const list = [...LISTS[kindOf(id)].peek()]
    const i = list.findIndex((s) => s.file === fileOf(id))
    if (i < 0 || !list[i + by]) return
    ;[list[i], list[i + by]] = [list[i + by], list[i]]
    LISTS[kindOf(id)].set(list)
}

export function setStyleOn(id: StyleId, on: boolean) {
    const list = LISTS[kindOf(id)]
    list.set(list.peek().map((s) => (s.file === fileOf(id) ? { ...s, on } : s)))
}

const monitors: Gio.FileMonitor[] = []

function watch(kind: StyleKind) {
    const monitor = Gio.File.new_for_path(STYLE_DIRS[kind]).monitor_directory(Gio.FileMonitorFlags.NONE, null)
    monitor.connect("changed", debounce(250, () => (readFiles(kind), apply())))
    monitors.push(monitor)
}

export function initCss() {
    const often = crashedOften()
    if (failed >= 2 || often) {
        failed = 0
        GLib.unlink(TRYING)
        GLib.unlink(CRASHES)
        const hadTheme = settings.theme.style.peek() !== ""
        if (enabled.peek() || hadTheme) {
            enabled.set(false)
            settings.theme.style.set("")
            const why = often ? `The shell stopped ${MAX_CRASHES} times within an hour, and one of your styles could be the reason.` : "The shell stopped twice right after loading your styles."
            const themeText = hadTheme ? " The pictures of your theme are off too, until you pick the theme again." : ""
            notify("Custom CSS is off", `${why} You can turn them on again in Customize > Custom CSS.${themeText}`)
        }
    }
    privateDir(STATE_DIR)
    ensureDir(STYLE_DIRS.own)
    KINDS.forEach(readFiles)
    const theme = themeOfStyle(settings.theme.style.peek())
    if (theme && isAllowed(theme)) loadThemeFonts(theme)
    if (sharedPath("css")) ensureDir(STYLE_DIRS.shared)
    apply()
    for (const state of [settings.theme.style.get, folderThemes, allowed, enabled.get, own.get, styles.get, cssVars, asking, webFileChanges]) state.subscribe(apply)
    linkAnswers.subscribe(() => (readFiles("shared"), apply()))
    KINDS.forEach(watch)
    timeout(20_000, deleteUnusedWebFiles)
}
