// Makes one file out of a theme to give it to others, adds such a file, and updates a theme to a newer version without losing what
// you changed in it.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { readBytes, writeBytes } from "../../../lib/files/bytes"
import { parseJson } from "../../../lib/files/own-file"
import { sharedPath } from "../../../lib/files/shared-folder"
import { copyWithoutNotes } from "../../../lib/pictures/clean-picture"
import { READY_THEME_FOLDER } from "../../../lib/pictures/pictures"
import { CACHE_DIR, ensureDir, exists, HOME, writeText } from "../../../lib/util"
import { groupOf, isMixed, partOf } from "../../../settings/scopes"
import { same } from "../../../settings/store"
import { Look } from "../../../settings/types"
import { isSameFont } from "../fonts/fonts"
import { Mode } from "./active-theme"
import { READY_THEMES, readyData, readyFiles, readyOriginal, ReadyTheme, sumOfText } from "./ready-themes"
import { keepUsed } from "./theme-files"
import { canEdit, changeTheme, CREDITS, DATA, FolderTheme, folderThemes, forgetTheme, isThemeFile, Original, readData, refreshThemes, themeCss, ThemeData, themeFile, themeIn, Version, withPictures } from "./theme-folders"
import { familiesOf } from "./theme-fonts"
import { creditsIn, deleteFolder, file, folderOf, freePlace, inTurn, makeFolder, MAX_FILE, MB, MOST_FILES, nameFor, pickData, problemOf, rootOf, sizeOf, ThemeError } from "./theme-storage"

/** The ready-made theme that one of yours was made of, when it has changed since then */
export function newerReady({ original }: FolderTheme): ReadyTheme | null {
    const ready = original?.from && READY_THEMES.find((t) => t.folder === original.from)
    if (!ready) return null
    const now = readyOriginal(ready)
    return same(original.files, now.files) && same(original.versions, now.versions) && same(original.look, now.look) ? null : ready
}

/** What the names of these files end with */
export const ENDING = ".agstheme"
const FORMAT = "ags-shell-theme"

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
