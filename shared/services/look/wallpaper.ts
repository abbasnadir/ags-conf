// The wallpaper and the list to pick from. Follows changes of the files: pictures that come, go, get another
// name or are edited.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createComputed, createState } from "gnim"
import { isPicture } from "../../lib/pictures/image"
import { findPicture } from "../../lib/pictures/pictures"
import { runTool } from "../../lib/tools"
import { CACHE_DIR, debounce, ensureDir, exists, expandHome, readText, writeText } from "../../lib/util"
import { settings } from "../../settings/options"
import { WallpaperFit } from "../../settings/types"
import { notify } from "../desktop/notifications"
import { READY_WALLPAPERS } from "./themes/ready-themes"
import { regenerate } from "./theme"
import { isSaving, quietly } from "./themes/theme-in-use"

const IMAGE_EXT = /\.(png|jpe?g|webp|bmp|gif|tiff?)$/i

/** Minute in which the wallpaper was last changed */
const CHANGED = `${CACHE_DIR}/wallpaper-changed`

const [wallpapers, setWallpapers] = createState<string[]>([])
export { wallpapers }

/** What each program calls it */
const FITS: Record<WallpaperFit, { resize: string; mode: string; cover: string }> = {
    fill: { resize: "crop", mode: "fill", cover: "cover" },
    fit: { resize: "fit", mode: "fit", cover: "contain" },
    center: { resize: "no", mode: "center", cover: "contain" },
}

const show = (file: string, transition: string) =>
    runTool("wallpaper", { file, transition, ...(FITS[settings.wallpaper.fit.peek()] ?? FITS.fill) })

/** Numbers of the last wallpaper that was picked, and of the newest one that is on the screen */
let [started, finished] = [0, 0]
let isSilent = false

/** Shows the one in the settings. */
async function showCurrent(transition = true) {
    const turn = ++started
    ensureDir(CACHE_DIR)
    writeText(CHANGED, String(Math.floor(GLib.get_real_time() / 60e6)))
    await show(settings.wallpaper.current.peek(), transition ? settings.wallpaper.transition.peek() : "none")
    // A big picture can take longer than the one that was picked after it, and would then hide that one.
    if (turn < finished) await show(settings.wallpaper.current.peek(), "none")
    finished = Math.max(finished, turn)
}

/** It appears on the screen because the setting changes, which also happens when another theme is picked. */
export function setWallpaper(path: string) {
    if (!isPicture(path)) {
        notify("Wallpaper not found", `${path} was moved or deleted.`)
        refreshWallpapers()
        return
    }
    settings.wallpaper.cameByItself.set("")
    if (path === settings.wallpaper.current.peek()) showAgain()
    else settings.wallpaper.current.set(path)
}

/** One that the shell picks. There is nothing to save or to undo then. */
function changeTo(path: string) {
    settings.wallpaper.cameByItself.set(path)
    quietly(() => settings.wallpaper.current.set(path))
}

function showAgain() {
    // It can be another picture now with the same name.
    if (settings.theme.source.peek() === "wallpaper") void regenerate()
    void showCurrent()
}

/** For a file that has another path now and is still the same picture */
function setPath(path: string) {
    isSilent = true
    quietly(() => settings.wallpaper.current.set(path))
    isSilent = false
}

/** When the picture is gone: its copy, or else the first other one. */
function replaceMissing() {
    const current = settings.wallpaper.current.peek()
    if (exists(current)) return
    const copy = findPicture(current)
    if (copy !== current) return setPath(copy)
    const other = wallpapers.peek()[0]
    if (!other) return
    notify("Your wallpaper is gone", `${GLib.path_get_basename(current)} was moved or deleted, so you see another one now.`)
    changeTo(other)
}

function imagesIn(dir: string): string[] {
    const files: string[] = []
    if (!exists(dir)) return files
    try {
        const en = Gio.File.new_for_path(dir).enumerate_children(
            "standard::name,standard::type",
            Gio.FileQueryInfoFlags.NONE,
            null,
        )
        let info: Gio.FileInfo | null
        while ((info = en.next_file(null)) !== null) {
            if (info.get_file_type() === Gio.FileType.REGULAR && IMAGE_EXT.test(info.get_name())) {
                files.push(`${dir}/${info.get_name()}`)
            }
        }
    } catch (e) {
        console.error(`cannot read wallpaper dir ${dir}:`, e)
    }
    return files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

/** Your own pictures first, then the ones that come with the themes. */
export function refreshWallpapers() {
    const files = [...imagesIn(expandHome(settings.wallpaper.directory.peek())), ...READY_WALLPAPERS]
    setWallpapers(files)
    return files
}

/** Shows the wallpaper again, e.g. after logging in. */
export async function restoreWallpaper() {
    replaceMissing()
    const current = settings.wallpaper.current.peek()
    if (isPicture(current)) await show(current, "none")
}

let monitor: Gio.FileMonitor | null = null

function watchFolder() {
    monitor?.cancel()
    const folder = Gio.File.new_for_path(expandHome(settings.wallpaper.directory.peek()))
    const { RENAMED, CHANGES_DONE_HINT } = Gio.FileMonitorEvent
    let renamed = ""
    let edited = false
    const follow = debounce(500, () => {
        refreshWallpapers()
        if (renamed && exists(renamed)) setPath(renamed)
        else if (edited && isPicture(settings.wallpaper.current.peek())) showAgain()
        else replaceMissing()
        renamed = ""
        edited = false
    })
    try {
        monitor = folder.monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null)
    } catch (e) {
        console.error("can't watch the wallpapers:", e)
        return
    }
    monitor.connect("changed", (_, file, other, event) => {
        const current = settings.wallpaper.current.peek()
        if (event === RENAMED && file.get_path() === (renamed || current)) renamed = other?.get_path() ?? ""
        // Some programs save to another file and then give it the name of the picture.
        if (event === RENAMED && other?.get_path() === current) edited = true
        if (event === CHANGES_DONE_HINT && file.get_path() === current) edited = true
        follow()
    })
}

/** Picks another one every few minutes. */
function changeByItself() {
    let timer = 0
    const restart = () => {
        if (timer) GLib.source_remove(timer)
        timer = 0
        const every = Number(settings.wallpaper.every.peek())
        if (!every) return
        timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 60, () => {
            if (GLib.get_real_time() / 60e6 - Number(readText(CHANGED)) >= every) changeTo(anyOther())
            return GLib.SOURCE_CONTINUE
        })
    }
    settings.wallpaper.every.get.subscribe(restart)
    restart()
}

export function initWallpaper() {
    refreshWallpapers()
    restoreWallpaper()
    settings.wallpaper.current.get.subscribe(() => {
        if (!isSilent && isPicture(settings.wallpaper.current.peek())) void showCurrent(!isSaving())
    })
    watchFolder()
    changeByItself()
    settings.wallpaper.fit.get.subscribe(() => void restoreWallpaper())
    settings.wallpaper.directory.get.subscribe(() => {
        refreshWallpapers()
        watchFolder()
    })
}

function anyOther() {
    const current = settings.wallpaper.current.peek()
    const others = refreshWallpapers().filter((w) => w !== current)
    return others[Math.floor(Math.random() * others.length)] ?? current
}

export const randomWallpaper = () => setWallpaper(anyOther())

/** The picture in the list that is on the screen. A theme has a copy of it with the same name. */
export const shownWallpaper = createComputed(() => {
    const [all, current] = [wallpapers(), settings.wallpaper.current()]
    return all.includes(current) ? current : (all.find((w) => GLib.path_get_basename(w) === GLib.path_get_basename(current)) ?? "")
})
