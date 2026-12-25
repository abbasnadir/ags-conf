// The wallpaper and the list to pick from. Follows changes of the files: pictures that come, go, get another
// name or are edited. Like Windows, it keeps a copy of the wallpaper in case you delete the picture.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { runTool } from "../../lib/tools"
import { debounce, ensureDir, exists, expandHome, STATE_DIR } from "../../lib/util"
import { settings, THEME_WALLPAPERS } from "../../settings/options"
import { WallpaperFit } from "../../settings/types"
import { notify } from "../desktop/notifications"
import { regenerate } from "./theme"

const IMAGE_EXT = /\.(png|jpe?g|webp|bmp|gif|tiff?)$/i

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

export async function setWallpaper(path: string, transition = true) {
    if (!exists(path)) {
        notify("Wallpaper not found", `${path} was moved or deleted.`)
        refreshWallpapers()
        return
    }
    await show(path, transition ? settings.wallpaper.transition.peek() : "none")
    settings.wallpaper.current.set(path)
    keepCopy()
    if (settings.theme.source.peek() === "wallpaper") await regenerate()
}

const COPIES = `${STATE_DIR}/wallpaper`

/** Copies the current wallpaper and removes the copy of the last one. */
function keepCopy() {
    const path = settings.wallpaper.current.peek()
    if (path.startsWith(`${COPIES}/`) || !exists(path)) return
    const old = imagesIn(COPIES)
    ensureDir(COPIES)
    // Another name each time, so that a changed picture isn't taken for the old one.
    const copy = `${COPIES}/${GLib.get_real_time()}-${GLib.path_get_basename(path)}`
    Gio.File.new_for_path(path).copy_async(
        Gio.File.new_for_path(copy), Gio.FileCopyFlags.OVERWRITE, GLib.PRIORITY_LOW, null, null,
        (file, res) => {
            try {
                file!.copy_finish(res)
                for (const f of old) GLib.unlink(f)
            } catch (e) {
                console.error("could not keep a copy of the wallpaper:", e)
            }
        },
    )
}

/** When the picture is gone: its copy, or else the first other one. */
function replaceMissing() {
    const current = settings.wallpaper.current.peek()
    if (exists(current)) return
    const copy = imagesIn(COPIES).at(-1)
    if (copy) return settings.wallpaper.current.set(copy)
    const other = wallpapers.peek()[0]
    if (!other) return
    notify("Your wallpaper is gone", `${GLib.path_get_basename(current)} was moved or deleted. This is another one.`)
    setWallpaper(other)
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
    const files = [...imagesIn(expandHome(settings.wallpaper.directory.peek())), ...imagesIn(THEME_WALLPAPERS)]
    setWallpapers(files)
    return files
}

/** Shows the wallpaper again, e.g. after logging in. */
export async function restoreWallpaper() {
    replaceMissing()
    const current = settings.wallpaper.current.peek()
    if (exists(current)) await show(current, "none")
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
        if (renamed && exists(renamed)) settings.wallpaper.current.set(renamed)
        else if (edited && exists(settings.wallpaper.current.peek())) setWallpaper(settings.wallpaper.current.peek())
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

/** When it was last changed. The name of its copy starts with that, so it's also known after a restart. */
const lastChange = () => Number(GLib.path_get_basename(imagesIn(COPIES).at(-1) ?? "0").split("-")[0]) / 60e6

/** Picks another one every few minutes. */
function changeByItself() {
    let timer = 0
    const restart = () => {
        if (timer) GLib.source_remove(timer)
        timer = 0
        const every = Number(settings.wallpaper.every.peek())
        if (!every) return
        timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 60, () => {
            if (GLib.get_real_time() / 60e6 - lastChange() >= every) randomWallpaper()
            return GLib.SOURCE_CONTINUE
        })
    }
    settings.wallpaper.every.get.subscribe(restart)
    restart()
}

export function initWallpaper() {
    refreshWallpapers()
    restoreWallpaper()
    if (imagesIn(COPIES).length === 0) keepCopy()
    watchFolder()
    changeByItself()
    settings.wallpaper.fit.get.subscribe(() => void restoreWallpaper())
    settings.wallpaper.directory.get.subscribe(() => {
        refreshWallpapers()
        watchFolder()
    })
}

export async function randomWallpaper() {
    const list = refreshWallpapers()
    if (list.length === 0) return
    const others = list.filter((w) => w !== settings.wallpaper.current.peek())
    const pick = (others.length ? others : list)[Math.floor(Math.random() * (others.length || list.length))]
    await setWallpaper(pick)
}
