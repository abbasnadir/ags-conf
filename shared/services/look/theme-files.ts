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
import { readShared, sharedPath } from "../../lib/shared-folder"
import { debounce, ensureDir, exists, readText, sh, writeText } from "../../lib/util"
import { savedCommands } from "../../settings/commands"
import { settings } from "../../settings/options"
import { ColorOverrides } from "../../lib/color"
import { Look } from "../../settings/types"
import { addStyle, addThemeStyle, loadThemeFonts, STYLE_DIR, StyleId, stylesOf, styleSource, StyleSource, stylesToSave, styleText, themeProblems } from "./custom-css"
import { canCopy, keepPicture } from "./pictures"
import { colorsFor, readyLook, READY_THEMES, ReadyTheme, sameColors } from "./ready-themes"
import { currentLook, selectedName } from "./saved-themes"
import { familiesOf, isSameFont, themeFontFiles, themesWithFonts } from "./theme-fonts"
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
    PICTURES,
    readData,
    refreshThemes,
    startOf,
    STYLE,
    styleOf,
    themeCalled,
    ThemeData,
    themeFile,
    themeOfStyle,
    themePicture,
    Version,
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

function folderOfThemes() {
    const path = sharedPath(THEME_FOLDER)
    if (!path) throw new ThemeError("Your themes folder is a link. Open Customize > System to allow it")
    ensureDir(path)
    return path
}

/** Fills a new folder, and only puts it in its place when everything worked. `name` may have a theme already, which it replaces. */
async function makeFolder(name: string, fill: (folder: string) => Promise<void>) {
    // A theme can be a link to a folder in another place, which then changes there.
    const place = sharedPath(`${THEME_FOLDER}/${name}`) ?? `${folderOfThemes()}/${name}`
    const around = GLib.path_get_dirname(place)
    ensureDir(folderOfThemes())
    // Names with a dot aren't themes.
    const [unfinished, before] = [`${around}/.unfinished`, `${around}/.before`]
    try {
        for (const path of [unfinished, before]) deleteFolder(path)
        ensureDir(unfinished)
        await fill(unfinished)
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

/** Some letters are two in JavaScript, and half of one can't be in a name. */
const shortened = (text: string, letters: number) => [...text].slice(0, letters).join("")

/** A name that a folder can have */
const nameFor = (name: string) => themeName(shortened(name.replace(/[/\p{C}]/gu, "-").replace(/^[\s.]+/, ""), 60).trim()) ?? "Theme"

/** With a number when there is one with that name already */
function freeName(wanted: string) {
    const themes = folderOfThemes()
    let name = wanted
    for (let i = 2; exists(`${themes}/${name}`); i++) name = `${shortened(wanted, 55)} ${i}`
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
        const clean = shortened(stem.replace(/[^\p{L}\p{N} ._-]/gu, "-").replace(/^[^\p{L}\p{N}]+/u, ""), 60) || kind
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
    const own = themeIn(folder)
    return own ? themeFile(own, name) === path : folder.startsWith(`${READY_THEME_FOLDER}/`)
}

/** For packCss(). A style of a theme can't bring along files from another place, because it may come from somebody else. */
const taker = (files: ReturnType<typeof collector>, folder: string, before: string, onProblem: (text: string) => void) => (path: string, kind: "picture" | "font") => {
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

/** Dark and light of the theme with these colors, when it was made for both. Another wallpaper of yours is for both of them. */
function versionsNow(look: Look): ThemeData["versions"] {
    if (look["theme.source"] !== "color") return undefined
    const colors = (look["theme.overrides"] ?? {}) as ColorOverrides
    const wallpaper = String(look["wallpaper.current"] ?? "")
    const { selected } = settings.theme
    const isPicked = (t: FolderTheme) => Number(selectedName(t) === selected.peek())
    const own = folderThemes
        .peek()
        .filter(canEdit)
        .sort((a, b) => isPicked(b) - isPicked(a))
        .flatMap((t) => {
            const at = (v: Version) => ({ ...v, wallpaper: themePicture(t, v.wallpaper) ?? "" })
            return t.versions ? [{ dark: at(t.versions.dark), light: at(t.versions.light) }] : []
        })
    const fitting = [...own, ...READY_THEMES.map(({ dark, light }) => ({ dark, light }))].filter((v) => sameColors(v.dark.colors, colors) || sameColors(v.light.colors, colors))
    const whole = fitting.find((v) => v.dark.wallpaper && v.light.wallpaper && [v.dark.wallpaper, v.light.wallpaper].includes(wallpaper))
    if (whole || !fitting.length) return whole
    const { dark, light } = fitting[0]
    return { dark: { ...dark, wallpaper }, light: { ...light, wallpaper } }
}

/** Who made the pictures of the theme that the look is built on */
function creditsOf(style: string) {
    if (readyStyle(style)) return readText(GLib.path_get_dirname(themeStyle(style)) + `/${CREDITS}`)
    const own = themeOfStyle(style)
    return own ? creditsIn(folderOf(own)) : null
}

function creditsIn(folder: string | null) {
    const own = folder && themeIn(folder)
    if (own) return readShared(`${THEME_FOLDER}/${own.name}/${CREDITS}`)
    return folder?.startsWith(`${READY_THEME_FOLDER}/`) && exists(`${folder}/${CREDITS}`) ? readText(`${folder}/${CREDITS}`) : null
}

/** Who made the pictures that were taken from other themes, together with what is known already */
function withCreditsOf(paths: string[], known: string | null) {
    const themes = new Set([...READY_THEMES.map((t) => `${READY_THEME_FOLDER}/${t.folder}`), ...folderThemes.peek().map(folderOf)])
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
    /** Pictures that come along without being used. They keep their names. */
    pictures?: string[]
}

async function write(name: string, { look, versions, styles, commands, fontsOf: from, credits, pictures = [] }: Contents, isAllowedToRun: boolean) {
    const problems: string[] = []
    const files = collector()
    const theme = await makeFolder(name, async (folder) => {
        for (const path of pictures) files.add(path, "pictures")
        const picture = (path: string) => {
            if (!path.startsWith("/")) return path
            if (isPicture(path)) return files.add(path, "pictures")
            problems.push(`This picture can't be copied: ${path}`)
            return ""
        }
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
        const look = currentLook()
        const style = String(look["theme.style"] ?? "")
        const contents = {
            look,
            versions: versionsNow(look),
            styles: stylesToSave(withYours),
            commands: withCommands ? itemCommands() : {},
            fontsOf: themesWithFonts().find((t) => t === themeOfStyle(style)),
            credits: creditsOf(style),
        }
        return write(freeName(nameFor(name)), contents, true)
    })

const folderOf = (theme: FolderTheme) => sharedPath(`${THEME_FOLDER}/${theme.name}`)
const themeIn = (folder: string) => folderThemes.peek().find((t) => folderOf(t) === folder)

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
        return write(
            name,
            { look, versions, styles: stylesOf(theme).map(styleSource), commands, fontsOf: theme, credits: creditsIn(folderOf(theme)), pictures },
            mayRun,
        )
    })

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
        let css = packCss(source.css, source.base, taker(files, source.folder, to ? "../" : "", onProblem), onProblem, source.folder !== "")
        for (const { path, family } of await fontsIn(source, themeIn(source.folder))) {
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
            const credits = source.folder ? withCreditsOf(files.sources(), creditsIn(target)) : ""
            const added = addThemeStyle(to, source.name, css, (folder) => {
                moveFiles(unfinished, folder)
                if (credits) writeText(`${folder}/${CREDITS}`, credits, false)
            })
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
            else file(`${from}/${name}`).move(file(`${to}/${name}`), Gio.FileCopyFlags.NONE, null, null)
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

/** Takes a picture or a font out of a theme, but not one that the theme or the screen needs. Returns whether it's in the trash now. */
export const removeFile = ({ name: themeName }: FolderTheme, name: string) =>
    inTurn(async () => {
        const theme = themeCalled(themeName)
        const path = theme && themeFile(theme, name)
        if (!theme || !path) throw new ThemeError("This file doesn't exist anymore")
        const title = GLib.path_get_basename(name)
        const styles = stylesOf(theme).map((id) => styleText(id).toLowerCase())
        const isInStyle = (text: string) => [text, encodeURI(text)].some((t) => styles.some((css) => css.includes(t.toLowerCase())))
        const refuse = (why: string) => {
            throw new ThemeError(why)
        }
        if (name.startsWith("fonts/")) {
            const families = await familiesOf(path)
            const { font } = settings.theme
            const { clockFont } = settings.lock
            const chosen = [theme.look["theme.font"], theme.look["lock.clockFont"], font.peek(), clockFont.peek()].map(String)
            if (families.some((f) => chosen.some((c) => isSameFont(c, f)))) refuse(`“${families[0]}” is the font of this theme or of the shell. Choose another font first`)
            if (families.some(isInStyle)) refuse(`A style of this theme uses “${families[0]}”. Take the font out of the style first`)
        } else {
            const used = new Set([theme.versions?.dark.wallpaper, theme.versions?.light.wallpaper])
            for (const look of [theme.look, currentLook()]) withPictures(look, (p) => (used.add(p), p))
            if (used.has(name)) refuse(`“${title}” is a background in this theme, so it has to stay`)
            if (used.has(path)) refuse(`“${title}” is a background on your screen now. Choose another background first`)
            if (isInStyle(title)) refuse(`A style of this theme uses “${title}”. Take the picture out of the style first`)
        }
        let isInTrash = false
        if (!changeTheme(theme.name, () => (isInTrash = toTrash(path)))) refuse(`The shell can't change “${theme.name}”`)
        return isInTrash
    })

// ---------------------------------------------------------------- deleting

/** Returns whether it's in the trash now. */
export async function deleteTheme(theme: FolderTheme) {
    const folder = folderOf(theme)
    if (!folder) return false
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
    // Only the link when it is one. What is in the other place stays there.
    const isInTrash = toTrash(`${folderOfThemes()}/${theme.name}`)
    forgetTheme(theme.name)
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
export async function exportTheme(shown: FolderTheme, to: string, withFiles: boolean) {
    const theme = themeCalled(shown.name) ?? shown
    const paths = (withFiles ? [DATA, CREDITS, ...theme.css, ...theme.pictures, ...theme.fonts] : []).flatMap((name) => {
        const path = sharedPath(`${THEME_FOLDER}/${theme.name}/${name}`)
        return path && exists(path) ? [{ name, path }] : []
    })
    // As text, every 3 letters take the place of 4.
    const size = paths.reduce((sum, { path }) => sum + (sizeOf(path) * 4) / 3, 0)
    if (size > MAX_FILE - MB) throw new ThemeError(`“${theme.name}” is too big, because nobody can add a file of more than ${MAX_FILE / MB} MB. Delete some pictures or fonts in it first`)
    if (paths.length > MOST_FILES) throw new ThemeError(`“${theme.name}” has too many files, because nobody can add more than ${MOST_FILES}. Delete some pictures or fonts in it first`)
    const files: Record<string, string> = {}
    if (!withFiles) files[DATA] = GLib.base64_encode(new TextEncoder().encode(JSON.stringify(withoutFiles(theme), null, 2)))
    for (const { name, path } of paths) files[name] = GLib.base64_encode(await readBytes(path))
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
    return bytes.length <= 5 * MB ? "" : "is too big"
}

/** Unpacks it into its own folder. Nothing of it is used yet, see isAllowed(). */
export const importTheme = (path: string) =>
    inTurn(async () => {
        const isFile = GLib.file_test(path, GLib.FileTest.IS_REGULAR)
        if (!isFile) throw new ThemeError("This file doesn't exist")
        if (sizeOf(path) > MAX_FILE) throw new ThemeError(`This file is bigger than ${MAX_FILE / MB} MB`)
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
