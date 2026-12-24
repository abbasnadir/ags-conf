import Gio from "gi://Gio"
import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"
import { createState } from "gnim"
import { THEME_WALLPAPERS, settings } from "../lib/settings"
import { runTool } from "../lib/tools"
import { CACHE_DIR, ensureDir, exists, expandHome } from "../lib/util"
import { regenerate } from "./theme"

const THUMBS = `${CACHE_DIR}/thumbs`
const IMAGE_EXT = /\.(png|jpe?g|webp|bmp|gif|tiff?)$/i

const [wallpapers, setWallpapers] = createState<string[]>([])
export { wallpapers }

export async function setWallpaper(path: string, transition = true) {
    if (!exists(path)) return console.error(`wallpaper not found: ${path}`)
    await runTool("wallpaper", { file: path, transition: transition ? settings.wallpaper.transition.peek() : "none" })
    settings.wallpaper.current.set(path)
    if (settings.theme.source.peek() === "wallpaper") await regenerate()
}

function imagesIn(dir: string): string[] {
    const files: string[] = []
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

/** Returns a cached 320px thumbnail path, generating it if needed. */
export function thumbnail(path: string): string {
    ensureDir(THUMBS)
    const id = GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, path, -1)
    const thumb = `${THUMBS}/${id}.png`
    if (exists(thumb)) return thumb
    try {
        const pb = GdkPixbuf.Pixbuf.new_from_file_at_scale(path, 320, 200, true)
        pb.savev(thumb, "png", [], [])
        return thumb
    } catch (e) {
        console.error(`thumbnail(${path}):`, e)
        return path
    }
}

export async function restoreWallpaper() {
    const current = settings.wallpaper.current.peek()
    if (!exists(current)) return
    await runTool("wallpaper", { file: current, transition: "none" })
}

export async function randomWallpaper() {
    const list = refreshWallpapers()
    if (list.length === 0) return
    const others = list.filter((w) => w !== settings.wallpaper.current.peek())
    const pick = (others.length ? others : list)[Math.floor(Math.random() * (others.length || list.length))]
    await setWallpaper(pick)
}
