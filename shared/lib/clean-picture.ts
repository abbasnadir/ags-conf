// Copies pictures without the notes that cameras and programs hide in them: the place, date, phone, names, or a whole video.
// Only the notes are cut out. The picture is never compressed again, so it stays exactly the same.
//
// Every format has a list of the parts to keep, so that unknown ones are left out too.
import GdkPixbuf from "gi://GdkPixbuf"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { ensureDir } from "./util"

const textAt = (data: Uint8Array, at: number, length: number) => String.fromCharCode(...data.subarray(at, at + length))
const bytesOf = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))
const viewOf = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength)

function join(parts: Uint8Array[]) {
    const all = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0))
    let at = 0
    for (const part of parts) {
        all.set(part, at)
        at += part.length
    }
    return all
}

/** From `start` to `end`, which has to be inside of the file. */
function cut(data: Uint8Array, start: number, end: number) {
    if (!(end > start && end <= data.length)) throw new Error("the file is damaged")
    return data.subarray(start, end)
}

/** Which way up the photo goes, 1 = as it is. The only note that is needed to show it. */
function turnOf(exif: Uint8Array): number {
    try {
        const view = viewOf(exif)
        const little = exif[0] === 0x49
        const list = view.getUint32(4, little)
        for (let i = 0; i < view.getUint16(list, little); i++) {
            const entry = list + 2 + i * 12
            if (view.getUint16(entry, little) !== 0x0112) continue
            const turn = view.getUint16(entry + 8, little)
            return turn >= 1 && turn <= 8 ? turn : 1
        }
    } catch {
        // damaged notes
    }
    return 1
}

/** Notes with nothing but that */
const onlyTurn = (turn: number) =>
    new Uint8Array([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, turn, 0, 0, 0, 0, 0, 0, 0])

const EXIF = "Exif\0\0"

function cleanJpeg(data: Uint8Array) {
    const start = [cut(data, 0, 2)]
    const kept: Uint8Array[] = []
    let turn = 1
    let at = 2
    // Phones put more photos or a video after the end, which are left out too.
    while (at < data.length) {
        if (data[at] !== 0xff) throw new Error("the file is damaged")
        const marker = data[at + 1]
        if (marker === 0xff) {
            at++
            continue
        }
        if (marker === 0xd9) {
            kept.push(cut(data, at, at + 2))
            break
        }
        let end = at + 2 + ((data[at + 2] << 8) | data[at + 3])
        const part = cut(data, at, end)
        if (marker === 0xda) {
            // The picture itself, up to the next marker
            for (;;) {
                end = data.indexOf(0xff, end)
                if (end < 0 || end + 1 >= data.length) end = data.length
                else if (data[end + 1] === 0 || (data[end + 1] >= 0xd0 && data[end + 1] <= 0xd7)) {
                    end += 2
                    continue
                }
                break
            }
            kept.push(cut(data, at, end))
        } else if (marker === 0xe0) {
            // Longer ones have a small preview, which may show what was cropped away.
            if (part.length === 18 && textAt(part, 4, 5) === "JFIF\0") start.push(part)
        } else if (marker === 0xe1) {
            if (turn === 1 && textAt(part, 4, 6) === EXIF) turn = turnOf(part.subarray(10))
        } else if ((marker < 0xe0 || marker > 0xef) && marker !== 0xfe) kept.push(part)
        // How to read the colors
        else if (textAt(part, 4, 12) === "ICC_PROFILE\0" || textAt(part, 4, 5) === "Adobe") kept.push(part)
        at = end
    }
    if (turn !== 1) start.push(bytesOf("\xff\xe1\0\x22" + EXIF), onlyTurn(turn))
    return join([...start, ...kept])
}

const PNG_PARTS = /^(IHDR|PLTE|IDAT|IEND|tRNS|gAMA|cHRM|sRGB|iCCP|cICP|mDCV|cLLI|sBIT|bKGD|pHYs|acTL|fcTL|fdAT)$/

function cleanPng(data: Uint8Array) {
    const kept = [cut(data, 0, 8)]
    for (let at = 8; ; ) {
        const end = at + 12 + viewOf(data).getUint32(at)
        const part = cut(data, at, end)
        const name = textAt(part, 4, 4)
        if (PNG_PARTS.test(name)) kept.push(part)
        if (name === "IEND") return join(kept)
        at = end
    }
}

const WEBP_PARTS = /^(VP8X|VP8 |VP8L|ALPH|ANIM|ANMF|ICCP)$/

function cleanWebp(data: Uint8Array) {
    const kept: Uint8Array[] = []
    let info: Uint8Array | undefined
    let turn = 1
    for (let at = 12; at + 8 <= data.length; ) {
        const size = viewOf(data).getUint32(at + 4, true)
        const name = textAt(data, at, 4)
        // Some programs forget the empty byte that makes the last part even.
        const part = cut(data, at, Math.min(at + 8 + size + (size % 2), Math.max(data.length, at + 8 + size)))
        if (name === "EXIF") turn = turnOf(part.subarray(textAt(part, 8, 6) === EXIF ? 14 : 8))
        if (name === "VP8X") kept.push((info = part.slice()))
        else if (WEBP_PARTS.test(name)) kept.push(part)
        at += part.length
    }
    if (!kept.length) throw new Error("the file is damaged")
    if (info) {
        // It says which notes there are.
        info[8] &= ~(0x08 | 0x04)
        if (turn !== 1) {
            info[8] |= 0x08
            const note = onlyTurn(turn)
            kept.push(bytesOf(`EXIF${String.fromCharCode(note.length)}\0\0\0`), note)
        }
    }
    const all = join([data.slice(0, 12), ...kept])
    viewOf(all).setUint32(4, all.length - 8, true)
    return all
}

/** Repeating the animation, and colors */
const GIF_PROGRAMS = /^(NETSCAPE2\.0|ANIMEXTS1\.0|ICCRGBG1012)$/

function cleanGif(data: Uint8Array) {
    const colors = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0)
    const afterBlocks = (from: number) => {
        let at = from
        while (data[at]) at += data[at] + 1
        return at + 1
    }
    let at = 13 + colors(data[10])
    const kept = [cut(data, 0, at)]
    while (at < data.length && data[at] !== 0x3b) {
        const [kind, label] = [data[at], data[at + 1]]
        if (kind !== 0x21 && kind !== 0x2c) throw new Error("the file is damaged")
        const end = afterBlocks(kind === 0x2c ? at + 11 + colors(data[at + 9]) : at + 2)
        const part = cut(data, at, end)
        if (kind === 0x2c || label === 0xf9 || label === 0x01 || (label === 0xff && GIF_PROGRAMS.test(textAt(part, 3, 11)))) kept.push(part)
        at = end
    }
    return join([...kept, new Uint8Array([0x3b])])
}

/** Null for formats that aren't known here. */
export function withoutNotes(data: Uint8Array): Uint8Array | null {
    if (data[0] === 0xff && data[1] === 0xd8) return cleanJpeg(data)
    if (textAt(data, 0, 8) === "\x89PNG\r\n\x1a\n") return cleanPng(data)
    if (textAt(data, 0, 4) === "RIFF" && textAt(data, 8, 4) === "WEBP") return cleanWebp(data)
    if (/^GIF8[79]a$/.test(textAt(data, 0, 6))) return cleanGif(data)
    return null
}

/** Endings that copies keep. Pictures of any other kind become a PNG, which loses nothing either. */
export const KEPT_ENDING = /^\.(jpe?g|png|webp|gif)$/i

function saveAsPng(from: string, to: string, natural: boolean) {
    const [format] = GdkPixbuf.Pixbuf.get_file_info(from)
    const picture = format?.is_scalable() && !natural
        ? GdkPixbuf.Pixbuf.new_from_file_at_scale(from, 1920, 1920, true)!
        : GdkPixbuf.Pixbuf.new_from_file(from)
    const turned = picture.apply_embedded_orientation()!
    // Has none of the old notes
    const plain = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, turned.get_has_alpha(), 8, turned.get_width(), turned.get_height())!
    turned.copy_area(0, 0, turned.get_width(), turned.get_height(), plain, 0, 0)
    plain.savev(to, "png", [], [])
}

const read = (path: string) =>
    new Promise<Uint8Array>((resolve, reject) => {
        Gio.File.new_for_path(path).load_contents_async(null, (file, res) => {
            try {
                resolve(file!.load_contents_finish(res)[1])
            } catch (e) {
                reject(e)
            }
        })
    })

const write = (path: string, data: Uint8Array) =>
    new Promise<void>((resolve, reject) => {
        Gio.File.new_for_path(path).replace_contents_bytes_async(new GLib.Bytes(data), null, false, Gio.FileCreateFlags.NONE, null, (file, res) => {
            try {
                file!.replace_contents_finish(res)
                resolve()
            } catch (e) {
                reject(e)
            }
        })
    })

/** Never leaves half a picture, and never one that still has its notes. `natural` = a drawing keeps the size that it says it has. */
export async function copyWithoutNotes(from: string, to: string, natural = false): Promise<boolean> {
    const unfinished = `${to}.unfinished`
    try {
        ensureDir(GLib.path_get_dirname(to))
        GLib.unlink(unfinished)
        let clean: Uint8Array | null = null
        try {
            clean = withoutNotes(await read(from))
        } catch (e) {
            console.warn(`${from} is saved as a PNG:`, e)
        }
        if (clean) await write(unfinished, clean)
        else saveAsPng(from, unfinished, natural)
        if (GLib.rename(unfinished, to) !== 0) throw new Error("it can't be renamed")
        return true
    } catch (e) {
        console.error(`could not copy ${from}:`, e)
        GLib.unlink(unfinished)
        return false
    }
}
