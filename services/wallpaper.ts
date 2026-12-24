import Gio from "gi://Gio"
import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"
import { createState } from "gnim"
import { settings } from "../lib/settings"
import { CACHE_DIR, ensureDir, exists, expandHome, launch, sh } from "../lib/util"
import { regenerate } from "./theme"

const THUMBS = `${CACHE_DIR}/thumbs`
const IMAGE_EXT = /\.(png|jpe?g|webp|bmp|gif|tiff?)$/i

const [wallpapers, setWallpapers] = createState<string[]>([])
export { wallpapers }

async function daemonReady() {
    for (let i = 0; i < 30; i++) {
        if ((await sh(["sh", "-c", "awww query 2>/dev/null || true"])) !== "") return true
        await new Promise<void>((r) =>
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => (r(), GLib.SOURCE_REMOVE)),
        )
    }
    return false
}

async function ensureDaemon() {
    if ((await sh(["sh", "-c", "pgrep -x awww-daemon || true"])) === "") launch("awww-daemon")
    return daemonReady()
}

export async function setWallpaper(path: string, transition = true) {
    if (!exists(path)) return console.error(`wallpaper not found: ${path}`)
    if (!(await ensureDaemon())) return console.error("awww-daemon did not start")

    await sh([
        "awww",
        "img",
        path,
        "--transition-type",
        transition ? settings.wallpaper.transition.peek() : "none",
        "--transition-duration",
        "1.2",
        "--transition-fps",
        "60",
        "--transition-pos",
        "top-right",
    ])
    settings.wallpaper.current.set(path)
    if (settings.theme.source.peek() === "wallpaper") await regenerate()
}

export function refreshWallpapers() {
    const dir = expandHome(settings.wallpaper.directory.peek())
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
    files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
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
    if (!(await ensureDaemon())) return
    await sh(["awww", "img", current, "--transition-type", "none"])
}

export async function randomWallpaper() {
    const list = refreshWallpapers()
    if (list.length === 0) return
    const others = list.filter((w) => w !== settings.wallpaper.current.peek())
    const pick = (others.length ? others : list)[Math.floor(Math.random() * (others.length || list.length))]
    await setWallpaper(pick)
}
