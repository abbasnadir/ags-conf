// The folders of themes on the disk: making, replacing and deleting one all at once, and the names that they can have.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { readShared, sharedPath } from "../../../lib/files/shared-folder"
import { fits } from "../../../lib/pictures/picture-size"
import { CHANGES_FOLDER, READY_THEME_FOLDER, THEME_FOLDER, themeName } from "../../../lib/pictures/pictures"
import { ensureDir, exists, readText } from "../../../lib/util"
import { same } from "../../../settings/store"
import { CREDITS, DATA, FolderTheme, folderThemes, nameIn, PICTURES, placeOf, readData, refreshThemes, startOf, themeChanges, ThemeData, themeIn } from "./theme-folders"

export const MB = 1024 * 1024
export const MAX_FILE = 100 * MB
export const MAX_FONT = 30 * MB
const MAX_TEXT = 5 * MB
/** In a file from somebody else */
export const MOST_FILES = 300

/** An error whose text is for the user */
export class ThemeError extends Error {}

export const file = (path: string) => Gio.File.new_for_path(path)
export const sizeOf = (path: string) => file(path).query_info("standard::size", 0, null).get_size()

/** Also for a single file */
export function deleteFolder(path: string) {
    // What a link leads to isn't in here.
    if (GLib.file_test(path, GLib.FileTest.IS_SYMLINK) || !GLib.file_test(path, GLib.FileTest.IS_DIR)) return void GLib.unlink(path)
    const all = file(path).enumerate_children("standard::name,standard::type", Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null)
    for (let info = all.next_file(null); info; info = all.next_file(null)) {
        const inside = `${path}/${info.get_name()}`
        if (info.get_file_type() === Gio.FileType.DIRECTORY) deleteFolder(inside)
        else GLib.unlink(inside)
    }
    GLib.rmdir(path)
}

/** Whether it can be taken back. Not every disk has a trash. */
export function toTrash(path: string) {
    try {
        return file(path).trash(null)
    } catch {
        deleteFolder(path)
        return false
    }
}

/** The folder that a theme lies in, with all others of its kind */
export function rootOf(place: string) {
    const name = place.startsWith(`${CHANGES_FOLDER}/`) ? CHANGES_FOLDER : THEME_FOLDER
    const path = sharedPath(name)
    if (!path) throw new ThemeError(`Your ${name} folder is a link. Open Customize > System to allow it`)
    ensureDir(path)
    return path
}

/** Fills a new folder, and only puts it in its place when everything worked. `where` may have a theme already, which it replaces. */
export async function makeFolder(where: string, fill: (folder: string) => Promise<void>) {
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
export const shortened = (text: string, letters: number) => [...text].slice(0, letters).join("")

/** A name that a folder can have */
export const nameFor = (name: string) => themeName(shortened(name.replace(/[/\p{C}]/gu, "-").replace(/^[\s.]+/, ""), 60).trim()) ?? "Theme"

/** With a number when there is one with that name already */
export function freePlace(wanted: string) {
    const themes = rootOf(THEME_FOLDER)
    let name = wanted
    for (let i = 2; exists(`${themes}/${name}`); i++) name = `${shortened(wanted, 55)} ${i}`
    return placeOf(name)
}

export function creditsIn(folder: string | null) {
    const own = folder && themeAt(folder)
    if (own) return readShared(`${own.place}/${CREDITS}`)
    return folder?.startsWith(`${READY_THEME_FOLDER}/`) && exists(`${folder}/${CREDITS}`) ? readText(`${folder}/${CREDITS}`) : null
}

let running: Promise<unknown> = Promise.resolve()

/** One after the other, because they all use the same unfinished folder. */
export function inTurn<T>(job: () => Promise<T>): Promise<T> {
    const result = running.then(job)
    running = result.catch(() => {})
    return result
}

export const folderOf = (theme: FolderTheme | undefined) => (theme ? sharedPath(theme.place) : null)
export const themeAt = (folder: string) => (folder ? [...folderThemes.peek(), ...themeChanges.peek()].find((t) => folderOf(t) === folder) : undefined)

/** What theme.json has, without what is only known while the shell runs */
export const pickData = ({ look, id, original, versions, commands }: ThemeData): ThemeData => ({ id, look, versions, commands, original })

const FONTS = /^(\0\x01\0\0|OTTO|true|ttcf|wOFF|wOF2)/

export function isFontFile(path: string) {
    const stream = file(path).read(null)
    const start = startOf(stream.read_bytes(12, null).toArray())
    stream.close(null)
    return FONTS.test(start)
}

export function problemOf(name: string, bytes: Uint8Array) {
    if (name.startsWith("pictures/")) return PICTURES.test(startOf(bytes)) && fits(bytes) ? "" : "isn't a picture that the shell can use"
    if (name.startsWith("fonts/")) return FONTS.test(startOf(bytes)) && bytes.length <= MAX_FONT ? "" : "isn't a font"
    return bytes.length <= MAX_TEXT ? "" : "is too big"
}
