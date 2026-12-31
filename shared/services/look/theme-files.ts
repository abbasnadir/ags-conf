// Saves the current look as a theme with everything that it needs, and makes one file out of a theme to give it to others. What
// is in those folders, and who may use it, is in theme-folders.ts.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { copyWithoutNotes, KEPT_ENDING } from "../../lib/clean-picture"
import { isPicture } from "../../lib/image"
import { packCss } from "../../lib/own-css"
import { parseJson } from "../../lib/own-file"
import { fits } from "../../lib/picture-size"
import { THEME_FOLDER, THEME_STYLES, themeName, themeStyle } from "../../lib/pictures"
import { sharedPath } from "../../lib/shared-folder"
import { debounce, ensureDir, exists, readText, sh, writeText } from "../../lib/util"
import { savedCommands } from "../../settings/commands"
import { settings } from "../../settings/options"
import { Look } from "../../settings/types"
import { sharedStyle, StyleSource, stylesToSave, themeProblems } from "./custom-css"
import { canCopy, keepPicture } from "./pictures"
import { readyTheme, sameColors } from "./ready-themes"
import { currentLook, savedLook } from "./saved-themes"
import {
    allowTheme,
    CREDITS,
    DATA,
    FolderTheme,
    folderThemes,
    forgetTheme,
    initThemeFolders,
    isThemeFile,
    readData,
    refreshThemes,
    STYLE,
    styleOf,
    themeCalled,
    ThemeData,
    themeFont,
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

// ---------------------------------------------------------------- saving

/** Collects files for the folder of a theme and gives each a name that no other one has. */
function collector() {
    const files = new Map<string, string>()
    const add = (path: string, kind: "pictures" | "fonts") => {
        const known = files.get(`${kind} ${path}`)
        if (known) return known
        const [, stem, ending = ""] = GLib.path_get_basename(path).match(/^(.+?)(\.\w{1,5})?$/u)!
        const clean = stem.replace(/[^\p{L}\p{N} ._-]/gu, "-").replace(/^[^\p{L}\p{N}]+/u, "").slice(0, 60) || kind
        const end = kind === "fonts" || KEPT_ENDING.test(ending) ? ending.toLowerCase() : ".png"
        const taken = new Set([...files.values()].map((n) => n.toLowerCase()))
        let name = `${kind}/${clean}${end}`
        for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${kind}/${clean} ${i}${end}`
        files.set(`${kind} ${path}`, name)
        return name
    }
    const copy = async (folder: string, onProblem: (text: string) => void) => {
        for (const kind of ["pictures", "fonts"]) if ([...files.keys()].some((k) => k.startsWith(kind))) ensureDir(`${folder}/${kind}`)
        for (const [key, name] of files) {
            const path = key.slice(key.indexOf(" ") + 1)
            const isFont = name.startsWith("fonts/")
            if (!isThemeFile(name)) onProblem(`A theme can't have this kind of file: ${path}`)
            else if (isFont) file(path).copy(file(`${folder}/${name}`), Gio.FileCopyFlags.NOFOLLOW_SYMLINKS, null, null)
            else if (!canCopy(path) || !(await copyWithoutNotes(path, `${folder}/${name}`, true))) onProblem(`This picture can't be copied: ${path}`)
        }
    }
    return { add, copy }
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
    if (THEME_STYLES.some((s) => s === style)) return readText(GLib.path_get_dirname(themeStyle(style)) + `/${CREDITS}`)
    const own = themeOfStyle(style)
    const path = own && sharedPath(`${THEME_FOLDER}/${own.name}/${CREDITS}`)
    return path ? readText(path) : null
}

type Parts = { look: Look; styles: StyleSource[]; commands: Record<string, string> }

async function save(name: string, { look, styles, commands }: Parts) {
    const problems: string[] = []
    const files = collector()
    refreshThemes()
    const theme = await makeFolder(name, async (folder) => {
        const picture = (path: string) => (path.startsWith("/") ? (isPicture(path) ? files.add(path, "pictures") : "") : path)
        const data: ThemeData = { look: withPictures(look, picture) }
        for (const key of ["theme.style", "css.styles", "css.enabled"]) delete data.look[key]
        const versions = versionsNow(look)
        if (versions) {
            const { dark, light } = versions
            data.versions = { dark: { ...dark, wallpaper: picture(dark.wallpaper) }, light: { ...light, wallpaper: picture(light.wallpaper) } }
        }
        if (Object.keys(commands).length) data.commands = commands

        const written = styles.filter((s) => s.css.trim())
        if (written.some((s) => !s.isBase)) ensureDir(`${folder}/css`)
        let count = 0
        for (const { name: title, css, base, isBase } of written) {
            // The number keeps their order.
            const label = title.replace(/^\d+ /, "").replace(/[^\p{L}\p{N} ._-]/gu, "-").slice(0, 60)
            const place = isBase ? STYLE : `css/${String(++count).padStart(2, "0")} ${label}.css`
            const take = (path: string, kind: "picture" | "font") => (isBase ? "" : "../") + files.add(path, `${kind}s`)
            if (!writeText(`${folder}/${place}`, packCss(css, base, take, (p) => problems.push(p)))) throw new ThemeError("Your theme can't be saved. Your disk may be full")
        }
        // The fonts of the theme that this one is made from may not be installed.
        const from = themeOfStyle(String(look["theme.style"] ?? ""))
        const has = new Set(from?.fonts.map((f) => GLib.path_get_basename(f)))
        for (const font of from?.fonts ?? []) {
            const path = themeFont(from!, font)
            if (path) files.add(path, "fonts")
        }
        for (const key of ["theme.font", "lock.clockFont"]) {
            for (const path of look[key] ? await fontFiles(String(look[key])) : []) if (!has.has(GLib.path_get_basename(path))) files.add(path, "fonts")
        }
        await files.copy(folder, (p) => problems.push(p))
        const credits = creditsOf(String(look["theme.style"] ?? ""))
        if (credits) writeText(`${folder}/${CREDITS}`, credits)
        if (!writeText(`${folder}/${DATA}`, JSON.stringify(data, null, 2))) throw new ThemeError("Your theme can't be saved. Your disk may be full")
    })
    // It's yours, so there is nothing to ask.
    allowTheme(theme, true)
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

/** Saves everything that the shell looks like now. */
export const saveTheme = (name: string, withCommands: boolean) =>
    inTurn(() => save(nameFor(name), { look: currentLook(), styles: stylesToSave(), commands: withCommands ? itemCommands() : {} }))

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

/** All of a theme in one file: a list of its files, which can't have links or lead to another folder. */
export async function exportTheme(theme: FolderTheme, to: string) {
    const files: Record<string, string> = {}
    for (const name of [DATA, CREDITS, ...theme.css, ...theme.pictures, ...theme.fonts]) {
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
        const wanted = nameFor(typeof data!.name === "string" ? data!.name : GLib.path_get_basename(path).slice(0, -ENDING.length))
        const themes = folderOfThemes()
        let name = wanted
        for (let i = 2; exists(`${themes}/${name}`); i++) name = `${wanted.slice(0, 55)} ${i}`
        forgetTheme(name)
        return makeFolder(name, async (folder) => {
            for (const [name, bytes] of contents) {
                ensureDir(GLib.path_get_dirname(`${folder}/${name}`))
                await writeBytes(`${folder}/${name}`, bytes)
            }
        })
    })

// ---------------------------------------------------------------- start

/** Older versions kept themes in settings.json, without their styles and pictures. */
async function takeOver() {
    for (const old of settings.theme.saved.peek()) {
        const look = savedLook(old)
        const styles = ((look["css.styles"] ?? []) as { file: string; on: boolean }[]).filter((s) => s.on).map((s) => sharedStyle(s.file))
        const themes = folderOfThemes()
        const base = nameFor(old.name)
        let name = base
        for (let i = 2; exists(`${themes}/${name}`); i++) name = `${base.slice(0, 55)} ${i}`
        await inTurn(() => save(name, { look, styles, commands: {} }))
        settings.theme.saved.set(settings.theme.saved.peek().filter((t) => t.name !== old.name))
    }
}

export function initThemes() {
    const refresh = debounce(500, refreshThemes)
    initThemeFolders(refresh)
}

export const takeOverOldThemes = () => takeOver().catch((e) => console.error("themes of older versions:", e))
