import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"
import { CACHE_DIR, ensureDir, exists } from "./util"

const THUMBS = `${CACHE_DIR}/thumbs`

/** Path of a smaller copy of a picture, made on first use. Falls back to the picture itself. */
export function scaledImage(path: string, width: number, height: number): string {
    ensureDir(THUMBS)
    // Same names as before for thumbnails, so existing ones are reused.
    const key = width === 320 ? path : `${path}@${width}x${height}`
    const copy = `${THUMBS}/${GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, key, -1)}.png`
    if (exists(copy)) return copy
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
