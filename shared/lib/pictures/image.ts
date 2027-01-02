// Pictures: checking, scaling down and using them in CSS.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"
import { fileFits } from "./picture-size"
import { CACHE_DIR, ensureDir, exists } from "../util"

const THUMBS = `${CACHE_DIR}/thumbs`
const MAX_SIZE = 100 * 1024 * 1024

/** Answers of isPicture, by path */
const checked = new Map<string, { state: string; ok: boolean }>()

/**
 * Whether GTK may load this as a picture. It loads them while drawing, so a device, a pipe or a gigantic picture would
 * freeze or crash the whole shell.
 */
export function isPicture(path: string | null | undefined): path is string {
    if (!path?.startsWith("/")) return false
    try {
        const info = Gio.File.new_for_path(path).query_info(
            "standard::type,standard::size,time::modified,time::modified-usec",
            Gio.FileQueryInfoFlags.NONE,
            null,
        )
        const size = info.get_size()
        if (info.get_file_type() !== Gio.FileType.REGULAR || size <= 0 || size > MAX_SIZE) return false
        const state = `${size} ${info.get_attribute_uint64("time::modified")}.${info.get_attribute_uint32("time::modified-usec")}`
        const known = checked.get(path)
        if (known?.state === state) return known.ok
        const ok = fileFits(path)
        checked.set(path, { state, ok })
        return ok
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

/** Something else after every change of a file, also by programs that set its time back. Copies have another one. */
export function exactState(path: string): string {
    try {
        const info = Gio.File.new_for_path(path).query_info("unix::inode,time::changed,time::changed-usec", Gio.FileQueryInfoFlags.NONE, null)
        return `${fileState(path)} ${info.get_attribute_uint64("unix::inode")} ${info.get_attribute_uint64("time::changed")}.${info.get_attribute_uint32("time::changed-usec")}`
    } catch {
        return ""
    }
}

/** Something else after every change of a file */
export function fileState(path: string): string {
    try {
        const info = Gio.File.new_for_path(path).query_info("standard::size,time::modified,time::modified-usec", Gio.FileQueryInfoFlags.NONE, null)
        return `${info.get_size()} ${info.get_attribute_uint64("time::modified")}.${info.get_attribute_uint32("time::modified-usec")}`
    } catch {
        return ""
    }
}

/** Path of an edited copy, made on first use. Falls back to the picture itself, also when `edit` returns null. */
function editedCopy(path: string, name: string, edit: () => GdkPixbuf.Pixbuf | null): string {
    ensureDir(THUMBS)
    // With the time of the last change, so that an edited picture gets a new copy.
    const key = `${path}@${name}@${fileState(path)}`
    const copy = `${THUMBS}/${GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, key, -1)}.png`
    if (exists(copy)) return copy
    if (!isPicture(path)) return path
    try {
        const picture = edit()
        if (!picture) return path
        picture.savev(copy, "png", [], [])
        return copy
    } catch (e) {
        console.error(`${name} copy of ${path}:`, e)
        return path
    }
}

/** Path of a smaller copy of a picture. */
export const scaledImage = (path: string, width: number, height: number) =>
    editedCopy(path, `${width}x${height}`, () => {
        const [, w, h] = GdkPixbuf.Pixbuf.get_file_info(path)
        if (w && h && w <= width && h <= height) return null
        return GdkPixbuf.Pixbuf.new_from_file_at_scale(path, width, height, true)
    })

/** Path of a square copy, cut off at the longer sides. */
export const squareImage = (path: string, size: number) =>
    editedCopy(path, `square${size}`, () => {
        const picture = GdkPixbuf.Pixbuf.new_from_file(path).apply_embedded_orientation()!
        const side = Math.min(picture.get_width(), picture.get_height())
        const x = Math.floor((picture.get_width() - side) / 2)
        const y = Math.floor((picture.get_height() - side) / 2)
        return picture.new_subpixbuf(x, y, side, side).scale_simple(size, size, GdkPixbuf.InterpType.BILINEAR)
    })

const { BILINEAR } = GdkPixbuf.InterpType

/** Path of a blurred copy, from 1 = a little to 5 = only colors. Shrinking and growing it is a cheap blur. */
export const blurredImage = (path: string, amount: number) =>
    editedCopy(path, `blur${amount}`, () => {
        const small = Math.round(320 / 2 ** amount)
        let picture = GdkPixbuf.Pixbuf.new_from_file_at_scale(path, small, small, true)!
        while (picture.get_width() < 640) picture = picture.scale_simple(picture.get_width() * 2, picture.get_height() * 2, BILINEAR)!
        return picture
    })

export const thumbnail = (path: string) => scaledImage(path, 320, 200)
