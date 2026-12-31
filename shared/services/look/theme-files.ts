// Saves the current look as a theme with everything that it needs, copies styles from one theme to another, and makes one file out
// of a theme to give it to others. What is in those folders, and who may use it, is in theme-folders.ts.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { copyWithoutNotes, KEPT_ENDING } from "../../lib/clean-picture"
import { isPicture } from "../../lib/image"
import { packCss } from "../../lib/own-css"
import { parseJson } from "../../lib/own-file"
import { fits } from "../../lib/picture-size"
import { readyStyle, READY_THEME_FOLDER, THEME_FOLDER, themeName, themeStyle } from "../../lib/pictures"
import { sharedPath } from "../../lib/shared-folder"
import { debounce, ensureDir, exists, readText, sh, writeText } from "../../lib/util"
import { savedCommands } from "../../settings/commands"
import { settings } from "../../settings/options"
import { ColorOverrides } from "../../lib/color"
import { Look } from "../../settings/types"
import { addStyle, addThemeStyle, loadThemeFonts, STYLE_DIR, StyleId, stylesOf, styleSource, StyleSource, stylesToSave, styleText, themeProblems } from "./custom-css"
import { canCopy, keepPicture } from "./pictures"
import { colorsFor, readyLook, ReadyTheme, readyTheme, sameColors } from "./ready-themes"
import { currentLook } from "./saved-themes"
import {
    allowTheme,
    canEdit,
    changeTheme,
    CREDITS,
    cssFile,
    DATA,
    FolderTheme,
    folderThemes,
    forgetTheme,
    hasAllowedCommands,
    initThemeFolders,
    isThemeFile,
    readData,
    refreshThemes,
    STYLE,
    styleOf,
    themeCalled,
    ThemeData,
    themeFile,
    themeOfStyle,
    themePicture,
    withPictures,
} from "./theme-folders"

const MB = 1024 * 1024
const MAX_FILE = 100 * MB
const MAX_FONT = 30 * MB
/** In a file from somebody else */
const MOST_FILES = 300

/** An error whose text is for the user */
export class ThemeError extends Error {}

const file = (path: string) => Gio.File.new_for_path(path)

function deleteFolder(path: string) {
    if (!exists(path)) return
    const all = file(path).enumerate_children("standard::name,standard::type", Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null)
    for (let info = all.next_file(null); info; info = all.next_file(null)) {
        const inside = `${path}/${info.get_name()}`
        if (info.get_file_type() === Gio.FileType.DIRECTORY) deleteFolder(inside)
        else GLib.unlink(inside)
    }
    GLib.rmdir(path)
}

function folderOfThemes() {
    const path = sharedPath(THEME_FOLDER)
    if (!path) throw new ThemeError("Your themes folder is a link. Open Customize > System to allow it")
    ensureDir(path)
    return path
}

/** Fills a new folder, and only puts it in its place when everything worked. `name` may have a theme already, which it replaces. */
async function makeFolder(name: string, fill: (folder: string) => Promise<void>) {
    const themes = folderOfThemes()
    // Names with a dot aren't themes.
    const [unfinished, before] = [`${themes}/.unfinished`, `${themes}/.before`]
    try {
        for (const path of [unfinished, before]) deleteFolder(path)
        ensureDir(unfinished)
        await fill(unfinished)
        const place = `${themes}/${name}`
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
    const theme = themeCalled(name)
    if (!theme) throw new ThemeError(`The shell can't read “${name}”`)
    return theme
}

/** A name that a folder can have */
export const nameFor = (name: string) => themeName(name.replace(/[/\p{C}]/gu, "-").replace(/^[\s.]+/, "").slice(0, 60).trim()) ?? "Theme"

/** With a number when there is one with that name already */
function freeName(wanted: string) {
    const themes = folderOfThemes()
    let name = wanted
    for (let i = 2; exists(`${themes}/${name}`); i++) name = `${wanted.slice(0, 55)} ${i}`
    return name
}

// ---------------------------------------------------------------- saving

const isSame = (a: string, b: string) => {
    const [one, two] = [a, b].map((path) => GLib.MappedFile.new(path, false).get_bytes())
    return one.equal(two)
}

type Kind = "pictures" | "fonts"

/** Collects files for a folder and gives each a name that no other one has. `into` = the folder has files already. */
function collector(into = "") {
    const files = new Map<string, string>()
    const add = (path: string, kind: Kind) => {
        const known = files.get(`${kind} ${path}`)
        if (known) return known
        const [, stem, ending = ""] = GLib.path_get_basename(path).match(/^(.+?)(\.\w{1,5})?$/u)!
        const clean = stem.replace(/[^\p{L}\p{N} ._-]/gu, "-").replace(/^[^\p{L}\p{N}]+/u, "").slice(0, 60) || kind
        const end = kind === "fonts" || KEPT_ENDING.test(ending) ? ending.toLowerCase() : ".png"
        const taken = new Set([...files.values()].map((n) => n.toLowerCase()))
        let name = `${kind}/${clean}${end}`
        const isTaken = () => taken.has(name.toLowerCase()) || (into !== "" && exists(`${into}/${name}`) && !isSame(path, `${into}/${name}`))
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
            else if (isFont) file(path).copy(file(`${folder}/${name}`), Gio.FileCopyFlags.NOFOLLOW_SYMLINKS, null, null)
            else if (!canCopy(path) || !(await copyWithoutNotes(path, `${folder}/${name}`, true))) onProblem(`This picture can't be copied: ${path}`)
        }
    }
    return { add, copy }
}

/** For packCss(). A style of a theme can't bring along files from another place, because it may come from somebody else. */
const taker = (files: ReturnType<typeof collector>, folder: string, before: string, onProblem: (text: string) => void) => (path: string, kind: "picture" | "font") => {
    if (!folder || path.startsWith(`${folder}/`)) return before + files.add(path, `${kind}s`)
    onProblem(`This isn't in the folder of the theme: ${path}`)
    return null
}

/** The files of a font: normal, bold, and both in italics. */
async function fontFiles(name: string) {
    const kinds = ["weight=80", "weight=200", "weight=80:slant=100", "weight=200:slant=100"]
    const plain = (text: string) => text.toLowerCase().replace(/\s+/g, "")
    const found = new Set<string>()
    for (const kind of kinds) {
        const [path = "", families = ""] = (await sh(["fc-match", "-f", "%{file}\t%{family}", "--", `${name.replace(/[\\:,-]/g, "\\$&")}:${kind}`])).split("\t")
        // Something else is used when it isn't there.
        if (!families.split(",").some((f) => plain(f) === plain(name)) || !exists(path)) continue
        if (file(path).query_info("standard::size", 0, null).get_size() <= MAX_FONT) found.add(path)
    }
    return [...found]
}

/** Dark and light of a theme that was made for both, when it is in use with its wallpaper. */
function versionsNow(look: Look): ThemeData["versions"] {
    const colors = (look["theme.overrides"] ?? {}) as Record<string, string>
    const wallpaper = look["wallpaper.current"]
    const ready = readyTheme(colors)
    if (ready && [ready.dark, ready.light].some((v) => v.wallpaper === wallpaper)) return { dark: ready.dark, light: ready.light }
    const isIn = (t: FolderTheme) => typeof wallpaper === "string" && t.pictures.some((p) => themePicture(t, p) === wallpaper)
    const own = folderThemes.peek().find((t) => t.versions && isIn(t) && [t.versions.dark, t.versions.light].some((v) => sameColors(v.colors, colors)))
    if (!own?.versions) return undefined
    const { dark, light } = own.versions
    const [a, b] = [themePicture(own, dark.wallpaper), themePicture(own, light.wallpaper)]
    return a && b ? { dark: { ...dark, wallpaper: a }, light: { ...light, wallpaper: b } } : undefined
}

/** Who made the pictures of the theme that the look is built on */
function creditsOf(style: string) {
    if (readyStyle(style)) return readText(GLib.path_get_dirname(themeStyle(style)) + `/${CREDITS}`)
    const own = themeOfStyle(style)
    const path = own && themePath(own, CREDITS)
    return path ? readText(path) : null
}

type Contents = {
    look: Look
    versions: ThemeData["versions"]
    styles: StyleSource[]
    commands: Record<string, string>
    /** A theme whose fonts come along, because they may not be installed */
    fontsOf?: FolderTheme
    credits: string | null
    /** Pictures that come along without being used. They keep their names. */
    pictures?: string[]
}

async function write(name: string, { look, versions, styles, commands, fontsOf: from, credits, pictures = [] }: Contents, isAllowedToRun: boolean) {
    const problems: string[] = []
    const files = collector()
    const theme = await makeFolder(name, async (folder) => {
        for (const path of pictures) files.add(path, "pictures")
        const picture = (path: string) => (path.startsWith("/") ? (isPicture(path) ? files.add(path, "pictures") : "") : path)
        const data: ThemeData = { look: withPictures(look, picture) }
        for (const key of ["theme.style", "css.enabled"]) delete data.look[key]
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
            if (!writeText(`${folder}/${place}`, packCss(css, base, take, onProblem))) throw new ThemeError("Your theme can't be saved. Your disk may be full")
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
        if (credits) writeText(`${folder}/${CREDITS}`, credits)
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
        const look = currentLook()
        const style = String(look["theme.style"] ?? "")
        const contents = {
            look,
            versions: versionsNow(look),
            styles: stylesToSave(withYours),
            commands: withCommands ? itemCommands() : {},
            fontsOf: themeOfStyle(style),
            credits: creditsOf(style),
        }
        return write(freeName(nameFor(name)), contents, true)
    })

const folderOf = (theme: FolderTheme) => sharedPath(`${THEME_FOLDER}/${theme.name}`)

/** What dark and light are after the current look was put into a theme that was made for both */
function updatedVersions(theme: FolderTheme, look: Look): ThemeData["versions"] {
    if (!theme.versions || look["theme.source"] !== "color") return undefined
    const mode = settings.theme.mode.peek()
    const other = mode === "dark" ? "light" : "dark"
    const now = { colors: colorsFor((look["theme.overrides"] ?? {}) as ColorOverrides, mode), wallpaper: String(look["wallpaper.current"] ?? "") }
    const rest = theme.versions[other]
    const versions = { [mode]: now, [other]: { ...rest, wallpaper: themePicture(theme, rest.wallpaper) ?? "" } }
    return versions as NonNullable<ThemeData["versions"]>
}

/** Puts the current look into a theme. Its styles, its fonts and the pictures that you added stay. */
export const updateTheme = (name: string) =>
    inTurn(async () => {
        refreshThemes()
        const theme = themeCalled(name)
        if (!theme || !canEdit(theme)) throw new ThemeError(`“${name}” can't be changed before you allow what is in it`)
        const look = currentLook()
        const versions = updatedVersions(theme, look)
        const collected = (from: Look, both: ThemeData["versions"]) => {
            const found = new Set([both?.dark.wallpaper, both?.light.wallpaper])
            withPictures(from, (p) => (found.add(p), p))
            return found
        }
        const [before, now] = [collected(theme.look, theme.versions), collected(look, versions)]
        const pictures = theme.pictures.flatMap((file) => {
            const path = themeFile(theme, file)
            return path && (!before.has(file) || now.has(path)) ? [path] : []
        })
        // Only for the items that had one, because others get the theme too.
        const mayRun = hasAllowedCommands(theme)
        const yours = mayRun ? itemCommands() : {}
        const commands = Object.fromEntries(Object.entries(theme.commands ?? {}).map(([place, run]) => [place, yours[place] ?? run]))
        const credits = themePath(theme, CREDITS)
        return write(
            name,
            { look, versions, styles: stylesOf(theme).map(styleSource), commands, fontsOf: theme, credits: credits && readText(credits), pictures },
            mayRun,
        )
    })

function themePath(theme: FolderTheme, name: string) {
    const path = sharedPath(`${THEME_FOLDER}/${theme.name}/${name}`)
    return path && exists(path) ? path : null
}

/** Makes a theme of yours out of a ready-made one, so that you can change its files. */
export const copyTheme = (theme: ReadyTheme, name = `My ${theme.name}`) =>
    inTurn(async () => {
        const from = `${READY_THEME_FOLDER}/${theme.folder}`
        const copy = await makeFolder(freeName(nameFor(name)), async (folder) => {
            const pictures = Array.from(file(`${from}/pictures`).enumerate_children("standard::name", 0, null), (info) => `pictures/${info.get_name()}`)
            ensureDir(`${folder}/pictures`)
            for (const name of [STYLE, CREDITS, ...pictures]) {
                if (isThemeFile(name) && exists(`${from}/${name}`)) await writeBytes(`${folder}/${name}`, await readBytes(`${from}/${name}`))
            }
            const named = (v: ReadyTheme["dark"]) => ({ ...v, wallpaper: `pictures/${GLib.path_get_basename(v.wallpaper)}` })
            const versions = { dark: named(theme.dark), light: named(theme.light) }
            const mode = settings.theme.mode.peek()
            const { "theme.style": _, ...look } = readyLook(theme, versions[mode])
            const data: ThemeData = { look: { ...look, "theme.mode": mode }, versions }
            if (!writeText(`${folder}/${DATA}`, JSON.stringify(data, null, 2))) throw new ThemeError("The copy can't be saved. Your disk may be full")
        })
        allowTheme(copy, true)
        return copy
    })

// ---------------------------------------------------------------- styles

/** The names that styles use for a font */
export const familiesOf = async (path: string) =>
    [...new Set((await sh(["fc-scan", "-f", "%{family}\\n", path])).split(/[,\n]/).map((f) => f.trim()))].filter(Boolean)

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
        if (!target || (to && !canEdit(to))) throw new ThemeError(`“${to?.name}” can't be changed before you allow what is in it`)
        const files = collector(target)
        let css = packCss(source.css, source.base, taker(files, source.folder, to ? "../" : "", onProblem), onProblem)
        for (const { path, family } of await fontsIn(source, folderThemes.peek().find((t) => folderOf(t) === source.folder))) {
            const name = files.add(path, "fonts")
            if (!to) css = `@font-face { font-family: "${family}"; src: url("${name}"); }\n${css}`
        }
        if (!to) {
            await files.copy(target, onProblem)
            return { name: source.name, problems, id: addStyle(source.name, css) }
        }
        // First next to the theme, because its files can only be changed all at once.
        const unfinished = `${folderOfThemes()}/.unfinished`
        try {
            deleteFolder(unfinished)
            ensureDir(unfinished)
            await files.copy(unfinished, onProblem)
            const added = addThemeStyle(to, source.name, css, (folder) => moveFiles(unfinished, folder))
            if (!added) throw new ThemeError(`The shell can't change “${to.name}”`)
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
            else GLib.rename(`${from}/${name}`, `${to}/${name}`)
        }
    }
}

/** Puts a picture or a font into one of your themes. Returns its name there. */
export const addFile = (theme: FolderTheme, path: string, kind: Kind) =>
    inTurn(async () => {
        const [folder, unfinished] = [folderOf(theme), `${folderOfThemes()}/.unfinished`]
        const isFine = kind === "pictures" ? isPicture(path) : !problemOf("fonts/", await readBytes(path))
        if (!folder || !isFine) throw new ThemeError(kind === "pictures" ? "The shell can't use this picture" : "The shell can't use this font")
        const files = collector(folder)
        const name = files.add(path, kind)
        const problems: string[] = []
        try {
            deleteFolder(unfinished)
            ensureDir(unfinished)
            await files.copy(unfinished, (p) => problems.push(p))
            if (problems.length) throw new ThemeError(problems[0])
            const now = changeTheme(theme.name, (to) => moveFiles(unfinished, to))
            if (!now) throw new ThemeError(`The shell can't change “${theme.name}”`)
            if (kind === "fonts") loadThemeFonts(now)
        } finally {
            deleteFolder(unfinished)
        }
        return name
    })

/** Takes a picture or a font out of a theme, but not a picture that the theme needs. */
export async function removeFile(theme: FolderTheme, name: string) {
    const used = [theme.versions?.dark.wallpaper, theme.versions?.light.wallpaper]
    withPictures(theme.look, (p) => (used.push(p), p))
    const title = GLib.path_get_basename(name)
    if (used.includes(name)) throw new ThemeError(`“${title}” is a background in this theme, so it has to stay`)
    if (stylesOf(theme).some((id) => styleText(id).includes(title))) throw new ThemeError(`A style of this theme uses “${title}”. Take it out of the style first`)
    changeTheme(theme.name, (folder) => file(`${folder}/${name}`).trash(null))
}

// ---------------------------------------------------------------- deleting

export async function deleteTheme(theme: FolderTheme) {
    const folder = sharedPath(`${THEME_FOLDER}/${theme.name}`)
    if (!folder) return
    // Its pictures may still be on the screen.
    const { wallpaper, lock } = settings
    const surfaces = settings.theme.surfaces
    const kept = new Map<string, string>()
    withPictures({ "wallpaper.current": wallpaper.current.peek(), "lock.picture": lock.picture.peek(), "theme.pictures": surfaces.peek() }, (p) => {
        if (p.startsWith(`${folder}/`)) kept.set(p, p)
        return p
    })
    for (const path of kept.keys()) kept.set(path, await keepPicture(path))
    const now = (path: string) => kept.get(path) ?? path
    if (kept.size) {
        wallpaper.current.set(now(wallpaper.current.peek()))
        lock.picture.set(now(lock.picture.peek()))
        surfaces.set(withPictures({ "theme.pictures": surfaces.peek() }, now)["theme.pictures"] as ReturnType<typeof surfaces.peek>)
    }
    if (settings.theme.style.peek() && settings.theme.style.peek() === styleOf(theme)) settings.theme.style.set("")
    try {
        file(folder).trash(null)
    } catch {
        deleteFolder(folder)
    }
    forgetTheme(theme.name)
    refreshThemes()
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
    new Promise<void>((resolve, reject) =>
        file(path).replace_contents_bytes_async(new GLib.Bytes(data), null, false, Gio.FileCreateFlags.NONE, null, (f, res) => {
            try {
                f!.replace_contents_finish(res)
                resolve()
            } catch (e) {
                reject(e)
            }
        }),
    )

/** Only colors and layout, so nothing in it belongs to somebody else, and nobody has to allow anything. */
function withoutFiles({ look, versions }: FolderTheme): ThemeData {
    const bare = withPictures(look, (p) => (p === "wallpaper" ? p : ""))
    for (const key of ["wallpaper.current", "lock.picture"]) if (!bare[key] && look[key]) delete bare[key]
    if (!versions) return { look: bare }
    const { dark, light } = versions
    return { look: bare, versions: { dark: { ...dark, wallpaper: "" }, light: { ...light, wallpaper: "" } } }
}

/** A theme in one file: a list of its files, which can't have links or lead to another folder. */
export async function exportTheme(theme: FolderTheme, to: string, withFiles: boolean) {
    const files: Record<string, string> = {}
    if (!withFiles) files[DATA] = GLib.base64_encode(new TextEncoder().encode(JSON.stringify(withoutFiles(theme), null, 2)))
    for (const name of withFiles ? [DATA, CREDITS, ...theme.css, ...theme.pictures, ...theme.fonts] : []) {
        const path = sharedPath(`${THEME_FOLDER}/${theme.name}/${name}`)
        if (path && exists(path)) files[name] = GLib.base64_encode(await readBytes(path))
    }
    await writeBytes(to, new TextEncoder().encode(JSON.stringify({ format: FORMAT, version: 1, name: theme.name, files })))
}

const startOf = (bytes: Uint8Array) => String.fromCharCode(...bytes.subarray(0, 12))
const PICTURES = /^(\x89PNG\r\n\x1a\n|\xff\xd8\xff|GIF8[79]a|RIFF[^]{4}WEBP)/
const FONTS = /^(\0\x01\0\0|OTTO|true|ttcf|wOFF|wOF2)/

function problemOf(name: string, bytes: Uint8Array) {
    if (name.startsWith("pictures/")) return PICTURES.test(startOf(bytes)) && fits(bytes) ? "" : "isn't a picture that the shell can use"
    if (name.startsWith("fonts/")) return FONTS.test(startOf(bytes)) && bytes.length <= MAX_FONT ? "" : "isn't a font"
    return bytes.length <= 5 * MB ? "" : "is too big"
}

/** Unpacks it into its own folder. Nothing of it is used yet, see isAllowed(). */
export const importTheme = (path: string) =>
    inTurn(async () => {
        const isFile = GLib.file_test(path, GLib.FileTest.IS_REGULAR)
        if (!isFile) throw new ThemeError("This file doesn't exist")
        if (file(path).query_info("standard::size", 0, null).get_size() > MAX_FILE) throw new ThemeError(`This file is bigger than ${MAX_FILE / MB} MB`)
        const data = parseJson(new TextDecoder().decode(await readBytes(path))) as { format?: unknown; name?: unknown; files?: unknown } | undefined
        const files = data?.format === FORMAT && data.files && typeof data.files === "object" ? Object.entries(data.files) : null
        if (!files) throw new ThemeError("This file isn't a theme")
        if (files.length > MOST_FILES) throw new ThemeError("This theme has too many files")
        const contents = files.map(([name, text]): [string, Uint8Array] => {
            if (!isThemeFile(name) || typeof text !== "string") throw new ThemeError(`A theme can't have this file: ${name.slice(0, 60)}`)
            const bytes = GLib.base64_decode(text)
            const problem = problemOf(name, bytes)
            if (problem) throw new ThemeError(`This theme is damaged: “${name}” ${problem}`)
            return [name, bytes]
        })
        const about = contents.find(([name]) => name === DATA)
        if (!about || !readData(new TextDecoder().decode(about[1]))) throw new ThemeError("This theme is damaged")
        // It never replaces one of yours.
        const name = freeName(nameFor(typeof data!.name === "string" ? data!.name : GLib.path_get_basename(path).slice(0, -ENDING.length)))
        forgetTheme(name)
        return makeFolder(name, async (folder) => {
            for (const [name, bytes] of contents) {
                ensureDir(GLib.path_get_dirname(`${folder}/${name}`))
                await writeBytes(`${folder}/${name}`, bytes)
            }
        })
    })

// ---------------------------------------------------------------- start

export function initThemes() {
    const refresh = debounce(500, refreshThemes)
    initThemeFolders(refresh)
}
