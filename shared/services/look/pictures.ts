// Keeps a copy of every picture that the look uses in ~/.config/ags-shell/pictures. So they come along when somebody gets that
// folder, and stay when you delete the picture, like in Windows. Your profile picture isn't copied, because it's personal,
// and neither are the notes in photos, such as where they were taken.
import GdkPixbuf from "gi://GdkPixbuf"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { mapOf, line } from "../../lib/check"
import { copyWithoutNotes } from "../../lib/clean-picture"
import { isPicture } from "../../lib/image"
import { copyName, PICTURE_FOLDER, THEME_WALLPAPERS } from "../../lib/pictures"
import { linkAnswers, sharedFiles, sharedPath } from "../../lib/shared-folder"
import { CACHE_DIR, debounce, ensureDir, exists, readText, writeText } from "../../lib/util"
import { settings } from "../../settings/options"
import { Look, SurfaceLook } from "../../settings/types"
import { savedLook } from "./saved-themes"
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

function picturesOf(look: Look): unknown[] {
    const surfaces = Object.values((look["theme.pictures"] ?? {}) as Record<string, SurfaceLook>)
    return [look["wallpaper.current"], look["lock.picture"], ...surfaces.map((s) => s.image)]
}

function usedPictures(): string[] {
    const now = {
        "wallpaper.current": settings.wallpaper.current.peek(),
        "lock.picture": settings.lock.picture.peek(),
        "theme.pictures": settings.theme.surfaces.peek(),
    }
    const all = [now, ...settings.theme.saved.peek().map(savedLook)].flatMap(picturesOf)
    // The others are "wallpaper" and "" for none.
    return [...new Set(all)].filter((p): p is string => typeof p === "string" && p.startsWith("/") && !p.startsWith(`${THEME_WALLPAPERS}/`))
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
const canCopy = (path: string) => isPicture(path) && !!GdkPixbuf.Pixbuf.get_file_info(path)[0]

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

let running = Promise.resolve()
const queueUpdate = debounce(1500, () => {
    running = running.then(update).catch((e) => console.error("pictures:", e))
})

export function initPictures() {
    const { theme, wallpaper, lock } = settings
    for (const o of [wallpaper.current, lock.picture, theme.surfaces, theme.saved]) o.get.subscribe(queueUpdate)
    // Also when one was edited
    wallpapers.subscribe(queueUpdate)
    linkAnswers.subscribe(queueUpdate)
    queueUpdate()
}
