// Saves the current look as a theme with everything that it needs, puts your changes into a theme, copies styles from one theme to
// another, and makes one file out of a theme to give it to others. What is in those folders, and who may use it, is in theme-folders.ts.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { copyWithoutNotes, KEPT_ENDING } from "../../lib/clean-picture"
import { isPicture } from "../../lib/image"
import { packCss } from "../../lib/own-css"
import { parseJson } from "../../lib/own-file"
import { fits } from "../../lib/picture-size"
import { CHANGES_FOLDER, READY_THEME_FOLDER, THEME_FOLDER, themeName } from "../../lib/pictures"
import { readShared, sharedPath } from "../../lib/shared-folder"
import { CACHE_DIR, debounce, ensureDir, exists, HOME, readText, sh, writeText } from "../../lib/util"
import { savedCommands } from "../../settings/commands"
import { settings } from "../../settings/options"
import { ColorOverrides } from "../../lib/color"
import { groupOf, isMixed, partOf } from "../../settings/scopes"
import { baseValues, same, setBaseValues } from "../../settings/store"
import { Changes, Look } from "../../settings/types"
import { activeTheme, AnyTheme, COLORS, hasVersions, Mode, readyVersions, themeWithId, WALLPAPER } from "./active-theme"
import { addStyle, addThemeStyle, loadThemeFonts, STYLE_DIR, StyleId, stylesOf, styleSource, StyleSource, stylesToSave, styleText, themeProblems, titleOf } from "./custom-css"
import { canCopy, keepPicture } from "./pictures"
import { picturesOf, readyLook, READY_THEMES, ReadyTheme } from "./ready-themes"
import { forgetUndo, lookIn } from "./theme-in-use"
import { familiesOf, isSameFont, themeFontFiles, themesWithFonts } from "./theme-fonts"
import {
    allowTheme,
    canEdit,
    changeTheme,
    CREDITS,
    cssFile,
    DATA,
    fileSum,
    FolderTheme,
    folderThemes,
    forgetTheme,
    hasAllowedCommands,
    initThemeFolders,
    isThemeFile,
    nameIn,
    Original,
    PICTURE_KEYS,
    PICTURES,
    placeOf,
    readData,
    readyPicture,
    refreshThemes,
    startOf,
    STYLE,
    themeChanges,
    themeCss,
    ThemeData,
    themeFile,
    themeIn,
    Version,
    withPictures,
} from "./theme-folders"

const MB = 1024 * 1024
const MAX_FILE = 100 * MB
const MAX_FONT = 30 * MB
const MAX_TEXT = 5 * MB
/** In a file from somebody else */
const MOST_FILES = 300

/** An error whose text is for the user */
export class ThemeError extends Error {}

const file = (path: string) => Gio.File.new_for_path(path)
const sizeOf = (path: string) => file(path).query_info("standard::size", 0, null).get_size()

function deleteFolder(path: string) {
    // What a link leads to isn't in here.
    if (GLib.file_test(path, GLib.FileTest.IS_SYMLINK)) return void GLib.unlink(path)
    if (!exists(path)) return
    const all = file(path).enumerate_children("standard::name,standard::type", Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null)
    for (let info = all.next_file(null); info; info = all.next_file(null)) {
        const inside = `${path}/${info.get_name()}`
        if (info.get_file_type() === Gio.FileType.DIRECTORY) deleteFolder(inside)
        else GLib.unlink(inside)
    }
    GLib.rmdir(path)
}

/** Whether it can be taken back. Not every disk has a trash. */
function toTrash(path: string) {
    try {
        return file(path).trash(null)
    } catch {
        deleteFolder(path)
        if (exists(path)) GLib.unlink(path)
        return false
    }
}

/** The folder that a theme lies in, with all others of its kind */
function rootOf(place: string) {
    const name = place.startsWith(`${CHANGES_FOLDER}/`) ? CHANGES_FOLDER : THEME_FOLDER
    const path = sharedPath(name)
    if (!path) throw new ThemeError(`Your ${name} folder is a link. Open Customize > System to allow it`)
    ensureDir(path)
    return path
}

/** Fills a new folder, and only puts it in its place when everything worked. `where` may have a theme already, which it replaces. */
async function makeFolder(where: string, fill: (folder: string) => Promise<void>) {
    const name = nameIn(where)
    const root = rootOf(where)
    // A theme can be a link to a folder in another place, which then changes there.
    const place = sharedPath(where) ?? `${root}/${name}`
    const around = GLib.path_get_dirname(place)
    // Names with a dot aren't themes.
    const [unfinished, before] = [`${around}/.unfinished`, `${around}/.before`]
    try {
        for (const path of [unfinished, before]) deleteFolder(path)
        ensureDir(unfinished)
        await fill(unfinished)
        // Otherwise the new one could take the place of a theme that works.
        if (sizeOf(`${unfinished}/${DATA}`) > MAX_TEXT || !readData(readText(`${unfinished}/${DATA}`))) throw new ThemeError(`“${name}” is damaged or too big`)
        if (exists(place) && GLib.rename(place, before) !== 0) throw new ThemeError(`The shell can't replace “${name}”`)
        if (GLib.rename(unfinished, place) !== 0) {
            GLib.rename(before, place)
            throw new ThemeError(`The shell can't save “${name}”`)
        }
        deleteFolder(before)
    } finally {
        deleteFolder(unfinished)
        refreshThemes()
    }
    const theme = themeIn(where)
    if (!theme) throw new ThemeError(`The shell can't read “${name}”`)
    return theme
}

/** Some letters are two in JavaScript, and half of one can't be in a name. */
const shortened = (text: string, letters: number) => [...text].slice(0, letters).join("")

/** A name that a folder can have */
const nameFor = (name: string) => themeName(shortened(name.replace(/[/\p{C}]/gu, "-").replace(/^[\s.]+/, ""), 60).trim()) ?? "Theme"

/** With a number when there is one with that name already */
function freePlace(wanted: string) {
    const themes = rootOf(THEME_FOLDER)
    let name = wanted
    for (let i = 2; exists(`${themes}/${name}`); i++) name = `${shortened(wanted, 55)} ${i}`
    return placeOf(name)
}

// ---------------------------------------------------------------- saving

const isSame = (a: string, b: string) => {
    const [one, two] = [a, b].map((path) => GLib.MappedFile.new(path, false).get_bytes())
    return one.equal(two)
}

type Kind = "pictures" | "fonts"

/** Collects files for a folder and gives each a name that no other one has. `into` = a folder that has files already. */
function collector(into = "") {
    const files = new Map<string, string>()
    const add = (path: string, kind: Kind) => {
        const known = files.get(`${kind} ${path}`)
        if (known) return known
        const [, stem, ending = ""] = GLib.path_get_basename(path).match(/^(.+?)(\.\w{1,5})?$/u)!
        const clean = shortened(stem.replace(/[^\p{L}\p{N} ._-]/gu, "-").replace(/^[^\p{L}\p{N}]+/u, ""), 60) || kind
        const end = kind === "fonts" || KEPT_ENDING.test(ending) ? ending.toLowerCase() : ".png"
        const taken = new Set([...files.values()].map((n) => n.toLowerCase()))
        let name = `${kind}/${clean}${end}`
        const own = themeAt(into)
        const isTaken = () => taken.has(name.toLowerCase()) || !!(own && readyPicture(own, name)) || (into !== "" && exists(`${into}/${name}`) && !isSame(path, `${into}/${name}`))
        for (let i = 2; isTaken(); i++) name = `${kind}/${clean} ${i}${end}`
        files.set(`${kind} ${path}`, name)
        return name
    }
    const copy = async (folder: string, onProblem: (text: string) => void) => {
        for (const kind of ["pictures", "fonts"]) if ([...files.keys()].some((k) => k.startsWith(kind))) ensureDir(`${folder}/${kind}`)
        for (const [key, name] of files) {
            const path = key.slice(key.indexOf(" ") + 1)
            const isFont = name.startsWith("fonts/")
            // Then it's the same one, see above.
            if (into && exists(`${folder}/${name}`)) continue
            if (!isThemeFile(name)) onProblem(`A theme can't have this kind of file: ${path}`)
            else if (isFont && !isFontFile(path)) onProblem(`This isn't a font: ${path}`)
            else if (isFont) file(path).copy(file(`${folder}/${name}`), Gio.FileCopyFlags.NOFOLLOW_SYMLINKS, null, null)
            else if (!canCopy(path) || !(await copyWithoutNotes(path, `${folder}/${name}`, true))) onProblem(`This picture can't be copied: ${path}`)
        }
    }
    /** Where they are from */
    const sources = () => [...files.keys()].map((key) => key.slice(key.indexOf(" ") + 1))
    return { add, copy, sources }
}

/** Whether it's one of the files of a theme. A path can start with the folder and still lead out of it. */
function isFileOf(folder: string, path: string) {
    const name = path.slice(folder.length + 1)
    if (!path.startsWith(`${folder}/`) || !isThemeFile(name)) return false
    const own = themeAt(folder)
    return own ? themeFile(own, name) === path : folder.startsWith(`${READY_THEME_FOLDER}/`)
}

/** For packCss(). A style of a theme can't bring along files from another place, because it may come from somebody else. */
const taker = (files: ReturnType<typeof collector>, folder: string, before: string, onProblem: (text: string) => void) => (named: string, kind: "picture" | "font") => {
    const own = themeAt(folder)
    // Your styles for a ready-made theme can use its pictures.
    const path = (own && named.startsWith(`${folder}/`) && !exists(named) && readyPicture(own, named.slice(folder.length + 1))) || named
    if (path !== named) return before + files.add(path, `${kind}s`)
    if (!folder || isFileOf(folder, path)) return before + files.add(path, `${kind}s`)
    onProblem(`This isn't in the folder of the theme: ${path}`)
    return null
}

/** The files of a font: normal, bold, and both in italics. Those of an installed one first. */
async function fontFiles(name: string) {
    const kinds = ["weight=80", "weight=200", "weight=80:slant=100", "weight=200:slant=100"]
    const found = new Set<string>()
    for (const kind of kinds) {
        const [path = "", families = ""] = (await sh(["fc-match", "-f", "%{file}\t%{family}", "--", `${name.replace(/[\\:,-]/g, "\\$&")}:${kind}`])).split("\t")
        // Something else is used when it isn't there.
        if (!families.split(",").some((f) => isSameFont(f, name)) || !exists(path)) continue
        if (sizeOf(path) <= MAX_FONT) found.add(path)
    }
    return found.size ? [...found] : themeFontFiles(name)
}

/** Who made the pictures of a theme, also of those that you added to a ready-made one */
function creditsOf({ ready, own, changes }: AnyTheme) {
    const texts = [ready ? creditsIn(`${READY_THEME_FOLDER}/${ready.folder}`) : null, creditsIn(folderOf(own ?? changes))].filter(Boolean)
    return texts.length ? texts.join("\n\n") : null
}

function creditsIn(folder: string | null) {
    const own = folder && themeAt(folder)
    if (own) return readShared(`${own.place}/${CREDITS}`)
    return folder?.startsWith(`${READY_THEME_FOLDER}/`) && exists(`${folder}/${CREDITS}`) ? readText(`${folder}/${CREDITS}`) : null
}

/** Who made the pictures that were taken from other themes, together with what is known already */
function withCreditsOf(paths: string[], known: string | null) {
    const themes = new Set([...READY_THEMES.map((t) => `${READY_THEME_FOLDER}/${t.folder}`), ...[...folderThemes.peek(), ...themeChanges.peek()].map(folderOf)])
    const folders = new Set(paths.map((path) => GLib.path_get_dirname(GLib.path_get_dirname(path))).filter((folder) => themes.has(folder)))
    const texts = [known, ...[...folders].map(creditsIn)]
    return texts.reduce<string>((all, text) => (!text || all.includes(text) ? all : all ? `${all}\n\n${text}` : text), "")
}

type Contents = {
    look: Look
    versions: ThemeData["versions"]
    styles: StyleSource[]
    commands: Record<string, string>
    /** A theme whose fonts come along, because they may not be installed */
    fontsOf?: FolderTheme
    credits: string | null
    original?: Original
}

async function write(place: string, { look, versions, styles, commands, fontsOf: from, credits, original }: Contents, isAllowedToRun: boolean) {
    const problems: string[] = []
    const files = collector()
    const theme = await makeFolder(place, async (folder) => {
        const picture = (path: string) => {
            if (!path.startsWith("/")) return path
            if (isPicture(path)) return files.add(path, "pictures")
            problems.push(`This picture can't be copied: ${path}`)
            return ""
        }
        const data: ThemeData = { id: GLib.uuid_string_random()!, look: withPictures(look, picture), original }
        if (versions) {
            const { dark, light } = versions
            data.versions = { dark: { ...dark, wallpaper: picture(dark.wallpaper) }, light: { ...light, wallpaper: picture(light.wallpaper) } }
        }
        if (Object.keys(commands).length) data.commands = commands

        // The theme may have older copies of yours already.
        const isOlder = (s: StyleSource) => !s.isBase && s.folder !== "" && styles.some((yours) => !yours.folder && yours.name === s.name)
        const written = styles.filter((s) => s.css.trim() && !isOlder(s))
        if (written.some((s) => !s.isBase)) ensureDir(`${folder}/css`)
        let count = 0
        for (const { name: title, css, base, folder: from, isBase } of written) {
            const place = isBase ? STYLE : cssFile(++count, title)
            const onProblem = (p: string) => problems.push(p)
            const take = taker(files, from, isBase ? "" : "../", onProblem)
            if (!writeText(`${folder}/${place}`, packCss(css, base, take, onProblem, from !== ""))) throw new ThemeError("Your theme can't be saved. Your disk may be full")
        }
        const has = new Set(from?.fonts.map((f) => GLib.path_get_basename(f)))
        for (const font of from?.fonts ?? []) {
            const path = themeFile(from!, font)
            if (path) files.add(path, "fonts")
        }
        for (const key of ["theme.font", "lock.clockFont"]) {
            for (const path of look[key] ? await fontFiles(String(look[key])) : []) if (!has.has(GLib.path_get_basename(path))) files.add(path, "fonts")
        }
        await files.copy(folder, (p) => problems.push(p))
        const allCredits = withCreditsOf(files.sources(), credits)
        if (allCredits) writeText(`${folder}/${CREDITS}`, allCredits)
        if (!writeText(`${folder}/${DATA}`, JSON.stringify(data, null, 2))) throw new ThemeError("Your theme can't be saved. Your disk may be full")
    })
    // It's yours, so there is nothing to ask.
    allowTheme(theme, isAllowedToRun)
    return { theme, problems: [...new Set([...problems, ...themeProblems(theme)])] }
}

/** Commands of bar items, which only go into a theme when you want that */
export const itemCommands = () => Object.fromEntries(Object.entries(savedCommands.peek()).flatMap(([place, c]) => (place.startsWith("item:") ? [[place, c.run]] : [])))

let running: Promise<unknown> = Promise.resolve()
/** One after the other, because they all use the same unfinished folder. */
function inTurn<T>(job: () => Promise<T>): Promise<T> {
    const result = running.then(job)
    running = result.catch(() => {})
    return result
}

/** Saves everything that the shell looks like now as a new theme. `withYours` = also your styles for all themes */
export const saveTheme = (name: string, withCommands: boolean, withYours: boolean) =>
    inTurn(() => {
        refreshThemes()
        const active = activeTheme.peek()
        const look = lookIn(settings.theme.mode.peek())
        const version = (mode: Mode): Version => {
            const { [COLORS]: colors, [WALLPAPER]: wallpaper } = lookIn(mode)
            return { colors: (colors ?? {}) as ColorOverrides, wallpaper: String(wallpaper ?? "") }
        }
        const contents = {
            look,
            versions: hasVersions(active) ? { dark: version("dark"), light: version("light") } : undefined,
            styles: stylesToSave(withYours),
            commands: withCommands ? itemCommands() : {},
            fontsOf: themesWithFonts().find((t) => t.place === (active.own ?? active.changes)?.place),
            credits: creditsOf(active),
            original: originalFor(active),
        }
        return write(freePlace(nameFor(name)), contents, true)
    })

/** The style and the pictures of a ready-made theme, by their name in it */
function readyFiles(ready: ReadyTheme) {
    const from = `${READY_THEME_FOLDER}/${ready.folder}`
    return new Map([STYLE, ...picturesOf(ready)].filter((name) => isThemeFile(name) && exists(`${from}/${name}`)).map((name) => [name, `${from}/${name}`]))
}

/** What a ready-made theme says, like a folder would say it */
function readyData(ready: ReadyTheme) {
    const named = (v: Version): Version => ({ ...v, wallpaper: `pictures/${GLib.path_get_basename(v.wallpaper)}` })
    const versions = { dark: named(ready.dark), light: named(ready.light) }
    const { "theme.style": _, ...look } = readyLook(ready, versions.dark)
    return { look, versions }
}

const sumOfText = (text: string) => GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, text.trim(), -1)!
const readyOriginal = (ready: ReadyTheme): Original => ({
    from: ready.folder,
    ...readyData(ready),
    files: Object.fromEntries([...readyFiles(ready)].map(([name, path]) => [name, name.endsWith(".css") ? sumOfText(readText(path) ?? "") : fileSum(path)])),
})

/** What a new theme is made of: the ready-made one in use, or the one that a theme of yours was made of */
const originalFor = ({ ready, own }: AnyTheme) => (ready ? readyOriginal(ready) : own?.original?.from ? own.original : undefined)

/** The ready-made theme that one of yours was made of, when it has changed since then */
export function newerReady({ original }: FolderTheme): ReadyTheme | null {
    const ready = original?.from && READY_THEMES.find((t) => t.folder === original.from)
    if (!ready) return null
    const now = readyOriginal(ready)
    return same(original.files, now.files) && same(original.versions, now.versions) && same(original.look, now.look) ? null : ready
}

const folderOf = (theme: FolderTheme | undefined) => (theme ? sharedPath(theme.place) : null)
const themeAt = (folder: string) => (folder ? [...folderThemes.peek(), ...themeChanges.peek()].find((t) => folderOf(t) === folder) : undefined)

/** The folder of a theme that your changes go into. A ready-made one only gets its own when there is something to put in. */
async function folderFor({ own, changes, changesPlace }: AnyTheme) {
    const known = own ?? changes
    if (known && !canEdit(known)) throw new ThemeError(`Allow what is in “${titleOf(known)}” before you change it. To do that, click the theme again`)
    if (known) return known
    const made = await makeFolder(changesPlace!, async (folder) => {
        if (!writeText(`${folder}/${DATA}`, JSON.stringify({ look: {} }))) throw new ThemeError("Your changes can't be saved. Your disk may be full")
    })
    allowTheme(made, true)
    return made
}

/** The same for a theme that isn't in use, from its id */
export const editableFolder = (id: string) => inTurn(() => folderFor(themeWithId(id)))

/** Copies files into the folder of a theme, and then changes the rest of it. First next to it, because that has to happen all at once. */
async function addTo(theme: FolderTheme, files: ReturnType<typeof collector>, onProblem: (text: string) => void, change = (_folder: string) => {}) {
    const unfinished = `${rootOf(theme.place)}/.unfinished`
    try {
        deleteFolder(unfinished)
        ensureDir(unfinished)
        await files.copy(unfinished, onProblem)
        const now = changeTheme(theme.place, (folder) => {
            moveFiles(unfinished, folder)
            change(folder)
        })
        if (!now) throw new ThemeError(`The shell can't change “${titleOf(theme)}”`)
        return now
    } finally {
        deleteFolder(unfinished)
    }
}

/** Puts these changes into the theme in use. Everything else in it stays. */
export const saveChanges = (changes: Changes) =>
    inTurn(async () => {
        refreshThemes()
        const active = activeTheme.peek()
        const theme = await folderFor(active)
        const folder = folderOf(theme)
        if (!folder) throw new ThemeError(`The shell can't change “${active.name}”`)
        const problems: string[] = []
        const onProblem = (text: string) => void problems.push(text)
        const files = collector(folder)
        const picture = (path: string) => {
            if (!path.startsWith("/")) return path
            // One of a ready-made theme stays there, so it changes with updates.
            const from = [folder, ...(active.ready ? [`${READY_THEME_FOLDER}/${active.ready.folder}`] : [])].find((f) => isFileOf(f, path))
            if (from) return path.slice(from.length + 1)
            if (isPicture(path)) return files.add(path, "pictures")
            onProblem(`This picture can't be copied: ${path}`)
            return ""
        }
        const [look, dark, light] = [changes.look, changes.dark, changes.light].map((part) => withPictures(part ?? {}, picture))
        const data: ThemeData = { ...pickData(theme), look: { ...theme.look, ...look } }
        const before = theme.versions ?? (active.ready && (Object.keys(dark).length || Object.keys(light).length) ? readyVersions(active.ready) : undefined)
        if (before) {
            const version = (old: Version, part: Look): Version => ({
                colors: (part[COLORS] ?? look[COLORS] ?? old.colors) as ColorOverrides,
                wallpaper: String(part[WALLPAPER] ?? look[WALLPAPER] ?? old.wallpaper),
            })
            data.versions = { dark: version(before.dark, dark), light: version(before.light, light) }
        }
        for (const key of ["theme.font", "lock.clockFont"]) {
            const has = new Set(theme.fonts.map((font) => GLib.path_get_basename(font)))
            for (const path of look[key] ? await fontFiles(String(look[key])) : []) if (!has.has(GLib.path_get_basename(path))) files.add(path, "fonts")
        }
        const credits = withCreditsOf(files.sources(), creditsIn(folder))
        let isWritten = false
        const now = await addTo(theme, files, onProblem, (to) => {
            if (credits) writeText(`${to}/${CREDITS}`, credits, false)
            isWritten = writeText(`${to}/${DATA}`, JSON.stringify(data, null, 2), false)
        })
        if (!isWritten) throw new ThemeError("Your changes can't be saved. Your disk may be full")
        return { theme: now, problems: [...new Set(problems)] }
    })

/** What theme.json has, without what is only known while the shell runs */
const pickData = ({ look, id, original, versions, commands }: ThemeData): ThemeData => ({ id, look, versions, commands, original })

/** Makes another theme of yours out of one, as it is saved. */
export const copyTheme = (id: string, name: string) =>
    inTurn(async () => {
        refreshThemes()
        const theme = themeWithId(id)
        const { ready, own, changes } = theme
        const folder = own ?? changes
        if (folder && !canEdit(folder)) throw new ThemeError(`Allow what is in “${theme.name}” before you copy it. To do that, click the theme`)
        const copy = await makeFolder(freePlace(nameFor(name)), async (to) => {
            // Yours are the newer ones.
            const all = ready ? readyFiles(ready) : new Map<string, string>()
            for (const name of folder ? [...folder.css, ...folder.pictures, ...folder.fonts] : []) all.set(name, themeFile(folder!, name) ?? "")
            for (const [name, path] of all) {
                if (!path) continue
                ensureDir(GLib.path_get_dirname(`${to}/${name}`))
                await writeBytes(`${to}/${name}`, await readBytes(path))
            }
            const data: ThemeData = own ? pickData(own) : { look: {} }
            if (ready) {
                const { look, versions } = readyData(ready)
                const yours = changes?.versions
                const wallpaper = changes?.look[WALLPAPER]
                const both = (mode: Mode): Version => ({
                    colors: yours?.[mode].colors ?? versions[mode].colors,
                    wallpaper: yours?.[mode].wallpaper || String(wallpaper ?? versions[mode].wallpaper),
                })
                data.look = { ...look, ...changes?.look }
                data.versions = { dark: both("dark"), light: both("light") }
            } else if (!own) data.look = { "theme.source": "wallpaper", "theme.overrides": {}, ...changes?.look }
            data.original = originalFor(theme)
            data.id = GLib.uuid_string_random()!
            const credits = creditsOf(theme)
            if (credits) writeText(`${to}/${CREDITS}`, credits)
            if (!writeText(`${to}/${DATA}`, JSON.stringify(data, null, 2))) throw new ThemeError("The copy can't be saved. Your disk may be full")
        })
        allowTheme(copy, folder ? hasAllowedCommands(folder) : true)
        return copy
    })

// ---------------------------------------------------------------- styles

/** Fonts of a theme that a style names. Only the theme loads them, so the style has to bring them along. */
async function fontsIn({ css, folder }: StyleSource, theme: FolderTheme | undefined) {
    const found: { path: string; family: string }[] = []
    for (const font of theme?.fonts ?? []) {
        const path = `${folder}/${font}`
        const family = (await familiesOf(path)).find((f) => css.toLowerCase().includes(f.toLowerCase()))
        if (family) found.push({ path, family })
    }
    return found
}

/** Copies a style with its pictures and fonts to one of your themes, or to those for all themes when `to` is null. */
export const copyStyle = (id: StyleId, to: FolderTheme | null) =>
    inTurn(async () => {
        const source = styleSource(id)
        const problems: string[] = []
        const onProblem = (p: string) => problems.push(p)
        const target = to ? folderOf(to) : STYLE_DIR
        if (!target || (to && !canEdit(to))) throw new ThemeError(`“${to && titleOf(to)}” can't be changed before you allow what is in it`)
        const files = collector(target)
        let css = packCss(source.css, source.base, taker(files, source.folder, to ? "../" : "", onProblem), onProblem, source.folder !== "")
        for (const { path, family } of await fontsIn(source, themeAt(source.folder))) {
            const name = files.add(path, "fonts")
            if (!to) css = `@font-face { font-family: "${family}"; src: url("${name}"); }\n${css}`
        }
        if (!to) {
            await files.copy(target, onProblem)
            return { name: source.name, problems, id: addStyle(source.name, css) }
        }
        // First next to the theme, because its files can only be changed all at once.
        const unfinished = `${rootOf(to.place)}/.unfinished`
        try {
            deleteFolder(unfinished)
            ensureDir(unfinished)
            await files.copy(unfinished, onProblem)
            const credits = source.folder ? withCreditsOf(files.sources(), creditsIn(target)) : ""
            const added = addThemeStyle(to, source.name, css, (folder) => {
                moveFiles(unfinished, folder)
                if (credits) writeText(`${folder}/${CREDITS}`, credits, false)
            })
            if (!added) throw new ThemeError(`The shell can't change “${titleOf(to)}”`)
            return { name: source.name, problems, id: added }
        } finally {
            deleteFolder(unfinished)
        }
    })

function moveFiles(from: string, to: string) {
    for (const kind of ["pictures", "fonts"]) {
        if (!exists(`${from}/${kind}`)) continue
        ensureDir(`${to}/${kind}`)
        const all = file(`${from}/${kind}`).enumerate_children("standard::name", 0, null)
        for (const info of all) {
            const name = `${kind}/${info.get_name()}`
            if (exists(`${to}/${name}`)) GLib.unlink(`${from}/${name}`)
            else file(`${from}/${name}`).move(file(`${to}/${name}`), Gio.FileCopyFlags.NONE, null, null)
        }
    }
}

/** Puts a picture or a font into a theme. Returns its name there. */
export const addFile = (theme: FolderTheme, path: string, kind: Kind) =>
    inTurn(async () => {
        const folder = folderOf(theme)
        const isFine = kind === "pictures" ? isPicture(path) : !problemOf("fonts/", await readBytes(path))
        if (!folder || !isFine) throw new ThemeError(kind === "pictures" ? "The shell can't use this picture" : "The shell can't use this font")
        const files = collector(folder)
        const name = files.add(path, kind)
        const now = await addTo(theme, files, (problem) => {
            throw new ThemeError(problem)
        })
        if (kind === "fonts") loadThemeFonts(now)
        return name
    })

const isInStyles = (theme: FolderTheme, text: string) => {
    const styles = stylesOf(theme).map((id) => styleText(id).toLowerCase())
    return [text, encodeURI(text)].some((t) => styles.some((css) => css.includes(t.toLowerCase())))
}

/** Why a picture has to stay in a theme, or "" when nothing uses it */
export function pictureUse(theme: FolderTheme, name: string): string {
    const title = GLib.path_get_basename(name)
    const used = new Set([theme.versions?.dark.wallpaper, theme.versions?.light.wallpaper])
    for (const look of [theme.look, lookIn("dark"), lookIn("light")]) withPictures(look, (p) => (used.add(p), p))
    if (used.has(name)) return `This theme uses “${title}” as a background or next to a bar, so it has to stay`
    if (used.has(themeFile(theme, name) ?? "")) return `“${title}” is on your screen now, as a background or next to a bar. Choose another picture there first`
    return isInStyles(theme, title) ? `A style of this theme uses “${title}”. Take the picture out of the style first` : ""
}

/** Takes a picture or a font out of a theme, but not one that the theme or the screen needs. Returns whether it's in the trash now. */
export const removeFile = ({ place }: FolderTheme, name: string) =>
    inTurn(async () => {
        const theme = themeIn(place)
        const path = theme && themeFile(theme, name)
        if (!theme || !path) throw new ThemeError("This file doesn't exist anymore")
        const refuse = (why: string) => {
            throw new ThemeError(why)
        }
        if (name.startsWith("fonts/")) {
            const families = await familiesOf(path)
            const { font } = settings.theme
            const { clockFont } = settings.lock
            const chosen = [theme.look["theme.font"], theme.look["lock.clockFont"], font.peek(), clockFont.peek()].map(String)
            if (families.some((f) => chosen.some((c) => isSameFont(c, f)))) refuse(`“${families[0]}” is the font of this theme or of the shell. Choose another font first`)
            if (families.some((f) => isInStyles(theme, f))) refuse(`A style of this theme uses “${families[0]}”. Take the font out of the style first`)
        } else {
            const why = pictureUse(theme, name)
            if (why) refuse(why)
        }
        let isInTrash = false
        if (!changeTheme(place, () => (isInTrash = toTrash(path)))) refuse(`The shell can't change “${titleOf(theme)}”`)
        return isInTrash
    })

// ---------------------------------------------------------------- deleting

/** You may use pictures of a theme in all themes, or in changes that you didn't save. They stay as they are when the theme doesn't. */
async function keepUsed(folder: string | null) {
    const { unsaved } = settings.theme
    const kept = new Map<string, string>()
    const change = (to: (p: string) => string) => {
        const changes = Object.fromEntries(Object.entries(unsaved.peek()).map(([section, look]) => [section, withPictures(look, to)]))
        return { changes, base: withPictures(baseValues(PICTURE_KEYS), to) }
    }
    change((p) => {
        if (folder && p.startsWith(`${folder}/`)) kept.set(p, p)
        return p
    })
    for (const path of kept.keys()) kept.set(path, await keepPicture(path))
    if (!kept.size) return
    const { changes, base } = change((p) => kept.get(p) ?? p)
    setBaseValues(PICTURE_KEYS, base)
    unsaved.set(changes)
}

/** Also for your changes to a ready-made theme, which is as it came then. Returns whether it's in the trash now. */
export async function deleteTheme(theme: FolderTheme) {
    const folder = folderOf(theme)
    if (!folder) return false
    await keepUsed(folder)
    // Only the link when it is one. What is in the other place stays there.
    const isInTrash = toTrash(`${rootOf(theme.place)}/${theme.name}`)
    forgetTheme(theme.place)
    forgetUndo(theme.place)
    refreshThemes()
    return isInTrash
}

// ---------------------------------------------------------------- one file for others

/** What the names of these files end with */
export const ENDING = ".agstheme"
const FORMAT = "ags-shell-theme"

const readBytes = (path: string) =>
    new Promise<Uint8Array>((resolve, reject) =>
        file(path).load_contents_async(null, (f, res) => {
            try {
                resolve(f!.load_contents_finish(res)[1])
            } catch (e) {
                reject(e)
            }
        }),
    )

const writeBytes = (path: string, data: Uint8Array) =>
    new Promise<void>((resolve, reject) => {
        // GIO never answers when there is nothing to write, such as for a style that is still empty.
        if (!data.length) return writeText(path, "") ? resolve() : reject(new ThemeError(`${path} can't be written`))
        file(path).replace_contents_bytes_async(new GLib.Bytes(data), null, false, Gio.FileCreateFlags.NONE, null, (f, res) => {
            try {
                f!.replace_contents_finish(res)
                resolve()
            } catch (e) {
                reject(e)
            }
        })
    })

/** A picture without the notes of cameras, which one that was put into the folder by hand can still have */
async function cleanBytes(path: string) {
    const copy = `${CACHE_DIR}/shared-picture`
    try {
        if (!(await copyWithoutNotes(path, copy, true))) throw new ThemeError(`The picture “${GLib.path_get_basename(path)}” is damaged. Delete it from the theme first`)
        return await readBytes(copy)
    } finally {
        GLib.unlink(copy)
    }
}

/** Only what belongs to a look. What you wrote yourself, such as the names of workspaces, is nothing for others. */
function forOthers(look: Look): Look {
    const known = Object.entries(look).flatMap(([key, value]) => (groupOf(key) ? [[key, isMixed(key) ? partOf(key, value, "look") : value]] : []))
    const { workspaces, ...rest } = Object.fromEntries(known) as Look
    const numbered = Object.entries(workspaces ?? {}).filter(([name]) => !name.startsWith("name:"))
    return numbered.length ? { ...rest, workspaces: Object.fromEntries(numbered) } : rest
}

/** The pictures and fonts that a theme needs. Ones that you replaced stay in its folder, but others don't have to get them. */
async function neededFiles(theme: FolderTheme) {
    const css = theme.css.map((file) => themeCss(theme, file).toLowerCase())
    const isInCss = (text: string) => [text, encodeURI(text)].some((t) => css.some((c) => c.includes(t.toLowerCase())))
    const used = new Set([theme.versions?.dark.wallpaper, theme.versions?.light.wallpaper])
    withPictures(theme.look, (p) => (used.add(p), p))
    const fonts: string[] = []
    for (const font of theme.fonts) {
        const families = await familiesOf(themeFile(theme, font) ?? "")
        const isChosen = families.some((f) => [theme.look["theme.font"], theme.look["lock.clockFont"]].some((c) => isSameFont(String(c), f)))
        if (isChosen || families.some(isInCss)) fonts.push(font)
    }
    return [...theme.pictures.filter((name) => used.has(name) || isInCss(GLib.path_get_basename(name))), ...fonts]
}

/** Your user name is in the paths to your files. */
function withoutHome(text: string, instead = "~") {
    const places = [HOME, GLib.filename_to_uri(HOME, null), encodeURI(HOME)].filter((place) => place.length > 1)
    return places.reduce((all, place) => all.split(place).reduce((done, part) => done + (/^[\w.-]/.test(part) ? place : instead) + part), text)
}

/** Only colors and layout, so nothing in it belongs to somebody else, and nobody has to allow anything. */
function withoutFiles({ id, look, versions }: ThemeData): ThemeData {
    const bare = withPictures(look, (p) => (p === "wallpaper" ? p : ""))
    for (const key of ["wallpaper.current", "lock.picture"]) if (!bare[key] && look[key]) delete bare[key]
    delete bare["theme.decor"]
    if (!versions) return { id, look: bare }
    const { dark, light } = versions
    return { id, look: bare, versions: { dark: { ...dark, wallpaper: "" }, light: { ...light, wallpaper: "" } } }
}

const bytesOf = (text: string) => new TextEncoder().encode(text)
const asBytes = (data: ThemeData) => bytesOf(JSON.stringify(data, null, 2))

/** A theme in one file: a list of its files, which can't have links or lead to another folder. */
export async function exportTheme(shown: FolderTheme, to: string, withFiles: boolean) {
    const theme = themeIn(shown.place) ?? shown
    // What you changed in the theme of somebody else is nothing for others.
    const { original: _, ...all } = pickData(theme)
    const commands = all.commands && Object.fromEntries(Object.entries(all.commands).map(([place, run]) => [place, withoutHome(run, "$HOME")]))
    const data: ThemeData = { ...all, commands, look: forOthers(all.look) }
    if (!data.id) {
        // From an older version of the shell
        data.id = GLib.uuid_string_random()!
        changeTheme(theme.place, (folder) => void writeText(`${folder}/${DATA}`, JSON.stringify({ ...pickData(theme), id: data.id }, null, 2), false))
    }
    const paths = (withFiles ? [CREDITS, ...theme.css, ...(await neededFiles(theme))] : []).flatMap((name) => {
        const path = sharedPath(`${theme.place}/${name}`)
        return path && exists(path) ? [{ name, path }] : []
    })
    // As text, every 3 letters take the place of 4.
    const size = paths.reduce((sum, { path }) => sum + (sizeOf(path) * 4) / 3, 0)
    if (size > MAX_FILE - MB) throw new ThemeError(`“${theme.name}” is too big, because nobody can add a file of more than ${MAX_FILE / MB} MB. Delete some pictures or fonts in it first`)
    if (paths.length > MOST_FILES) throw new ThemeError(`“${theme.name}” has too many files, because nobody can add more than ${MOST_FILES}. Delete some pictures or fonts in it first`)
    const files: Record<string, string> = { [DATA]: GLib.base64_encode(bytesOf(withoutHome(new TextDecoder().decode(asBytes(withFiles ? data : withoutFiles(data)))))) }
    for (const { name, path } of paths) {
        const bytes = name.startsWith("pictures/") ? await cleanBytes(path) : await readBytes(path)
        files[name] = GLib.base64_encode(/\.(css|txt)$/i.test(name) ? bytesOf(withoutHome(new TextDecoder().decode(bytes))) : bytes)
    }
    await writeBytes(to, new TextEncoder().encode(JSON.stringify({ format: FORMAT, version: 1, name: theme.name, files })))
}

const FONTS = /^(\0\x01\0\0|OTTO|true|ttcf|wOFF|wOF2)/

function isFontFile(path: string) {
    const stream = file(path).read(null)
    const start = startOf(stream.read_bytes(12, null).toArray())
    stream.close(null)
    return FONTS.test(start)
}

function problemOf(name: string, bytes: Uint8Array) {
    if (name.startsWith("pictures/")) return PICTURES.test(startOf(bytes)) && fits(bytes) ? "" : "isn't a picture that the shell can use"
    if (name.startsWith("fonts/")) return FONTS.test(startOf(bytes)) && bytes.length <= MAX_FONT ? "" : "isn't a font"
    return bytes.length <= MAX_TEXT ? "" : "is too big"
}

/** A theme that somebody shared, before it has a folder */
export type Shared = { name: string; data: ThemeData; files: Map<string, Uint8Array> }

export async function readTheme(path: string): Promise<Shared> {
    if (!GLib.file_test(path, GLib.FileTest.IS_REGULAR)) throw new ThemeError("This file doesn't exist")
    if (sizeOf(path) > MAX_FILE) throw new ThemeError(`This file is bigger than ${MAX_FILE / MB} MB`)
    const all = parseJson(new TextDecoder().decode(await readBytes(path))) as { format?: unknown; name?: unknown; files?: unknown } | undefined
    const packed = all?.format === FORMAT && all.files && typeof all.files === "object" ? Object.entries(all.files) : null
    if (!packed) throw new ThemeError("This file isn't a theme")
    if (packed.length > MOST_FILES) throw new ThemeError("This theme has too many files")
    const files = new Map(
        packed.map(([name, text]): [string, Uint8Array] => {
            if (!isThemeFile(name) || typeof text !== "string") throw new ThemeError(`A theme can't have this file: ${name.slice(0, 60)}`)
            const bytes = GLib.base64_decode(text)
            const problem = problemOf(name, bytes)
            if (problem) throw new ThemeError(`This theme is damaged: “${name}” ${problem}`)
            return [name, bytes]
        }),
    )
    const about = files.get(DATA)
    const data = about && readData(new TextDecoder().decode(about))
    if (!data) throw new ThemeError("This theme is damaged")
    files.delete(DATA)
    return { name: nameFor(typeof all!.name === "string" ? all!.name : GLib.path_get_basename(path).slice(0, -ENDING.length)), data, files }
}

/** Empty lines at the end of a style don't count, because saving leaves them out. */
const checksum = (name: string, bytes: Uint8Array) =>
    name.endsWith(".css") ? sumOfText(new TextDecoder().decode(bytes)) : GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA256, new GLib.Bytes(bytes))!
/** What came with it, which the file can't say about itself */
const originalOf = ({ data: { look, versions }, files }: Shared): Original => ({ look, versions, files: Object.fromEntries([...files].map(([name, bytes]) => [name, checksum(name, bytes)])) })

async function unpack(folder: string, data: ThemeData, files: Map<string, Uint8Array>) {
    for (const [name, bytes] of files) {
        ensureDir(GLib.path_get_dirname(`${folder}/${name}`))
        await writeBytes(`${folder}/${name}`, bytes)
    }
    await writeBytes(`${folder}/${DATA}`, asBytes(data))
}

/** Unpacks it into its own folder. Nothing of it is used yet, see isAllowed(). It never replaces one of yours. */
export const addShared = (shared: Shared) =>
    inTurn(() => {
        const place = freePlace(shared.name)
        forgetTheme(place)
        return makeFolder(place, (folder) => unpack(folder, { ...shared.data, original: originalOf(shared) }, shared.files))
    })

/** An older version of it that you added before. Themes that you made yourself are never updated from a file. */
export const olderVersion = ({ data }: Shared) => folderThemes.peek().find((t) => data.id !== undefined && t.id === data.id && t.original && !t.original.from)

/** What you changed since it came wins over the newer value. */
function merged(mine: Look, original: Look, newer: Look): Look {
    const isMine = (key: string) => !same(mine[key], original[key])
    return Object.fromEntries([...new Set([...Object.keys(newer), ...Object.keys(mine)])].map((key) => [key, isMine(key) ? mine[key] : newer[key]] as const).filter(([, value]) => value !== undefined))
}

function mergedVersions(mine: ThemeData["versions"], original: ThemeData["versions"], newer: ThemeData["versions"]): ThemeData["versions"] {
    if (!mine || !original || !newer) return newer ?? mine
    const both = (mode: Mode): Version => ({
        colors: merged(mine[mode].colors, original[mode].colors, newer[mode].colors),
        wallpaper: mine[mode].wallpaper !== original[mode].wallpaper ? mine[mode].wallpaper : newer[mode].wallpaper,
    })
    return { dark: both("dark"), light: both("light") }
}

/** A newer version of a theme together with what you changed in it */
async function withYours(theme: FolderTheme, before: Original, newer: Pick<Shared, "data" | "files">) {
    const files = new Map(newer.files)
    const yours = new Map<string, Uint8Array>()
    const unchanged = new Map<string, Uint8Array>()
    for (const name of [CREDITS, ...theme.css, ...theme.pictures, ...theme.fonts]) {
        const path = themeFile(theme, name)
        if (!path) continue
        const bytes = await readBytes(path)
        if (checksum(name, bytes) === before.files[name]) unchanged.set(name, bytes)
        else yours.set(name, bytes)
    }
    for (const [name, bytes] of yours) {
        const other = name === CREDITS && newer.files.get(name)
        const texts = [other || bytes, bytes].map((b) => new TextDecoder().decode(b))
        files.set(name, texts[1].includes(texts[0]) ? bytes : new TextEncoder().encode(texts.join("\n\n")))
    }
    // A style that you changed still needs the pictures as they were.
    const css = [...yours].filter(([name]) => name.endsWith(".css")).map(([, bytes]) => new TextDecoder().decode(bytes))
    for (const [name, bytes] of unchanged) if (css.some((text) => [name, encodeURI(name)].some((n) => text.includes(n)))) files.set(name, bytes)
    // Styles that you deleted stay away.
    for (const name of newer.files.keys()) if (name.endsWith(".css") && before.files[name] && !theme.css.includes(name)) files.delete(name)
    return { files, look: merged(theme.look, before.look, newer.data.look), versions: mergedVersions(theme.versions, before.versions, newer.data.versions) }
}

/** Updates a theme to a newer version and keeps what you changed in it. All of its files have to be allowed again. */
export const updateShared = ({ place }: FolderTheme, shared: Shared) =>
    inTurn(async () => {
        refreshThemes()
        const theme = themeIn(place)
        if (!theme?.original) throw new ThemeError("This theme doesn't exist anymore")
        const { files, look, versions } = await withYours(theme, theme.original, shared)
        await keepUsed(folderOf(theme))
        const now = await makeFolder(place, (folder) => unpack(folder, { ...shared.data, look, versions, original: originalOf(shared) }, files))
        forgetTheme(place)
        return now
    })

/** The same for a theme that you made of a ready-made one. What comes with the shell doesn't have to be allowed. */
export const updateFromReady = ({ place }: FolderTheme) =>
    inTurn(async () => {
        refreshThemes()
        const theme = themeIn(place)
        const ready = theme && newerReady(theme)
        if (!theme?.original || !ready) throw new ThemeError("There is nothing to update in this theme")
        if (!canEdit(theme)) throw new ThemeError(`Allow what is in “${theme.name}” before you update it. To do that, click the theme`)
        const newer = new Map<string, Uint8Array>()
        for (const [name, path] of readyFiles(ready)) newer.set(name, await readBytes(path))
        const credits = creditsIn(`${READY_THEME_FOLDER}/${ready.folder}`)
        if (credits) newer.set(CREDITS, new TextEncoder().encode(credits))
        const { files, look, versions } = await withYours(theme, theme.original, { data: readyData(ready), files: newer })
        await keepUsed(folderOf(theme))
        const unfinished = `${rootOf(place)}/.unfinished`
        try {
            deleteFolder(unfinished)
            ensureDir(unfinished)
            await unpack(unfinished, { ...pickData(theme), look, versions, original: readyOriginal(ready) }, files)
            const now = changeTheme(place, (folder) => {
                for (const name of [...files.keys(), DATA]) {
                    ensureDir(GLib.path_get_dirname(`${folder}/${name}`))
                    file(`${unfinished}/${name}`).move(file(`${folder}/${name}`), Gio.FileCopyFlags.OVERWRITE, null, null)
                }
                for (const name of [...theme.css, ...theme.pictures]) if (!files.has(name)) GLib.unlink(`${folder}/${name}`)
            })
            if (!now) throw new ThemeError(`The shell can't change “${theme.name}”`)
            return now
        } finally {
            deleteFolder(unfinished)
        }
    })

// ---------------------------------------------------------------- start

export function initThemes() {
    const refresh = debounce(500, refreshThemes)
    initThemeFolders(refresh)
}
