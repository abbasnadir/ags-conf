// The wallpaper and the list to pick from.
import Gio from "gi://Gio"
import { createState } from "gnim"
import { runTool } from "../../lib/tools"
import { exists, expandHome } from "../../lib/util"
import { settings, THEME_WALLPAPERS } from "../../settings/options"
import { regenerate } from "./theme"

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
