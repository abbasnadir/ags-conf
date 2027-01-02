// Keeps a copy of every picture that the look uses in ~/.config/ags-shell/pictures. So they come along when somebody gets that
// folder, and stay when you delete the picture, like in Windows. Your profile picture isn't copied, because it's personal,
// and neither are the notes in photos, such as where they were taken.
import GdkPixbuf from "gi://GdkPixbuf"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { mapOf, line } from "../../lib/check"
import { copyWithoutNotes } from "../../lib/pictures/clean-picture"
import { isPicture } from "../../lib/pictures/image"
import { CHANGES_FOLDER, copyName, PICTURE_FOLDER, READY_THEME_FOLDER, THEME_FOLDER } from "../../lib/pictures/pictures"
import { linkAnswers, sharedFiles, sharedPath } from "../../lib/files/shared-folder"
import { CACHE_DIR, debounce, ensureDir, exists, expandHome, readText, writeText } from "../../lib/util"
import { settings } from "../../settings/options"
import { baseValue } from "../../settings/store"
import { PICTURE_KEYS, withPictures } from "./themes/theme-folders"
import { wallpapers } from "./wallpaper"

/**
 * Name of each copy that was made here, and the size and date that its original had then. Copies that aren't in there came
 * with the folder, so they are never deleted.
 */
const MADE = `${CACHE_DIR}/pictures.json`
const checkMade = mapOf(line, line)

function readMade(): Record<string, string> {
    try {
        return checkMade(JSON.parse(readText(MADE) ?? "{}")) ?? {}
    } catch {
        return {}
    }
}

function usedPictures(): string[] {
    const all: unknown[] = []
    // Also those that a theme hides at the moment
    const looks = [Object.fromEntries(PICTURE_KEYS.map((key) => [key, baseValue(key)])), ...Object.values(settings.theme.unsaved.peek())]
    for (const look of looks) withPictures(look, (picture) => (all.push(expandHome(picture)), picture))
    // Themes have their own.
    const kept = [READY_THEME_FOLDER, sharedPath(THEME_FOLDER), sharedPath(CHANGES_FOLDER)]
    // The others are "wallpaper" and "" for none.
    return [...new Set(all)].filter((p): p is string => typeof p === "string" && p.startsWith("/") && !kept.some((folder) => folder && p.startsWith(`${folder}/`)))
}

function stateOf(path: string) {
    try {
        const info = Gio.File.new_for_path(path).query_info("standard::size,time::modified", Gio.FileQueryInfoFlags.NONE, null)
        return `${info.get_size()} ${info.get_attribute_uint64("time::modified")}`
    } catch {
        return ""
    }
}

/** Settings from others can have any path, and no other file of yours may end up in the folder that you share. */
export const canCopy = (path: string) => isPicture(path) && !!GdkPixbuf.Pixbuf.get_file_info(path)[0]

async function update() {
    const folder = sharedPath(PICTURE_FOLDER)
    if (!folder) return
    const made = readMade()
    const before = JSON.stringify(made)
    const used = new Set<string>()
    for (const path of usedPictures()) {
        if (path.startsWith(`${folder}/`)) {
            used.add(GLib.path_get_basename(path))
            continue
        }
        const name = copyName(path)
        used.add(name)
        const state = stateOf(path)
        const copy = `${folder}/${name}`
        if ((exists(copy) && made[name] === state) || !canCopy(path)) continue
        if (await copyWithoutNotes(path, copy)) made[name] = state
    }
    for (const name of sharedFiles(PICTURE_FOLDER) ?? []) {
        if (used.has(name) || !(name in made)) continue
        GLib.unlink(`${folder}/${name}`)
        delete made[name]
    }
    if (JSON.stringify(made) === before) return
    ensureDir(CACHE_DIR)
    writeText(MADE, JSON.stringify(made))
}

/** A copy of a picture that is about to be deleted, or the picture itself when there can't be one. */
export async function keepPicture(path: string): Promise<string> {
    const folder = sharedPath(PICTURE_FOLDER)
    const copy = `${folder}/${copyName(path)}`
    if (!folder || !canCopy(path) || !(await copyWithoutNotes(path, copy))) return path
    ensureDir(CACHE_DIR)
    writeText(MADE, JSON.stringify({ ...readMade(), [GLib.path_get_basename(copy)]: stateOf(path) }))
    return copy
}

let running = Promise.resolve()
const queueUpdate = debounce(1500, () => {
    running = running.then(update).catch((e) => console.error("pictures:", e))
})

export function initPictures() {
    const { theme, wallpaper, lock } = settings
    for (const o of [wallpaper.current, lock.picture, theme.surfaces, theme.decor, theme.swapped]) o.get.subscribe(queueUpdate)
    // Also when one was edited
    wallpapers.subscribe(queueUpdate)
    linkAnswers.subscribe(queueUpdate)
    queueUpdate()
}
