// Pictures: checking, scaling down and using them in CSS.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"
import { CACHE_DIR, ensureDir, exists } from "./util"

const THUMBS = `${CACHE_DIR}/thumbs`
const MAX_SIZE = 100 * 1024 * 1024

/**
 * Whether GTK may load this as a picture. It loads them while drawing, so a device or a pipe would
 * freeze or crash the whole shell.
 */
export function isPicture(path: string | null | undefined): path is string {
    if (!path?.startsWith("/")) return false
    try {
        const info = Gio.File.new_for_path(path).query_info(
            "standard::type,standard::size",
            Gio.FileQueryInfoFlags.NONE,
            null,
        )
        const size = info.get_size()
        return info.get_file_type() === Gio.FileType.REGULAR && size > 0 && size <= MAX_SIZE
    } catch {
        return false
    }
}

/** Path from "file:///a%20b" or "/a b", or null. */
export function localPath(address: string | null | undefined): string | null {
    if (!address) return null
    if (address.startsWith("/")) return address
    try {
        return GLib.filename_from_uri(address)[0]
    } catch {
        return null
    }
}

/** `url(...)` for a stylesheet, also for names with quotes, % or #. */
export const cssUrl = (path: string) => `url("${GLib.filename_to_uri(path, null)}")`

/** Style with a picture as background, "" when there is none. */
export const pictureStyle = (path: string | null | undefined) =>
    isPicture(path) ? `background-image: ${cssUrl(path)};` : ""

function changed(path: string): string {
    try {
        const info = Gio.File.new_for_path(path).query_info("time::modified,time::modified-usec", Gio.FileQueryInfoFlags.NONE, null)
        return `${info.get_attribute_uint64("time::modified")}.${info.get_attribute_uint32("time::modified-usec")}`
    } catch {
        return ""
    }
}

/** Path of a smaller copy of a picture, made on first use. Falls back to the picture itself. */
export function scaledImage(path: string, width: number, height: number): string {
    ensureDir(THUMBS)
    // With the time of the last change, so that an edited picture gets a new copy.
    const key = `${path}@${width}x${height}@${changed(path)}`
    const copy = `${THUMBS}/${GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, key, -1)}.png`
    if (exists(copy)) return copy
    if (!isPicture(path)) return path
    try {
        const [, w, h] = GdkPixbuf.Pixbuf.get_file_info(path)
        if (w && h && w <= width && h <= height) return path
        GdkPixbuf.Pixbuf.new_from_file_at_scale(path, width, height, true)!.savev(copy, "png", [], [])
        return copy
    } catch (e) {
        console.error(`scaledImage(${path}):`, e)
        return path
    }
}

export const thumbnail = (path: string) => scaledImage(path, 320, 200)
