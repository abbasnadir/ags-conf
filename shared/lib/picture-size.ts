// How big a picture says it is, from its first bytes. A small file can say that it's huge. Loading it would then take all
// memory, or stop the whole shell in a way that can't be caught, and it would do so again at every start.
import Gio from "gi://Gio"
import GLib from "gi://GLib"

/** Read at once. Some kinds have their size further back. */
const HEAD = 1024 * 1024
/** Phones make photos of 200 million pixels. */
const MAX_PIXELS = 225e6
const MAX_SIDE = 65535

type Size = [width: number, height: number]
/** Bytes of a file from anywhere in it, fewer or none after its end */
type Read = (at: number, length: number) => Uint8Array

/** For a kind that is known, but doesn't say how big it is */
const TOO_BIG: Size = [Infinity, Infinity]

const textAt = (d: Uint8Array, at: number, length: number) => String.fromCharCode(...d.subarray(at, at + length))
const viewOf = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength)
const biggest = (sizes: Size[]): Size => (sizes.length ? [Math.max(...sizes.map((s) => s[0])), Math.max(...sizes.map((s) => s[1]))] : TOO_BIG)

function jpegSize(read: Read): Size {
    let at = 2
    // The notes of a photo can be several MB, in parts of at most 64 KB.
    for (let parts = 0; parts < 20000; parts++) {
        const d = read(at, 9)
        if (d.length < 9 || d[0] !== 0xff) break
        const kind = d[1]
        // Parts without a length, and filling
        if (kind === 0xff) at++
        else if (kind === 0x01 || (kind >= 0xd0 && kind <= 0xd8)) at += 2
        else if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) return [(d[7] << 8) | d[8], (d[5] << 8) | d[6]]
        else at += 2 + ((d[2] << 8) | d[3])
    }
    return TOO_BIG
}

function tiffSize(read: Read): Size {
    const head = viewOf(read(0, 16))
    const little = head.getUint8(0) === 0x49
    const long = head.getUint16(2, little) === 43
    const start = long ? Number(head.getBigUint64(8, little)) : head.getUint32(4, little)
    const list = viewOf(read(start, 8))
    const count = long ? Number(list.getBigUint64(0, little)) : list.getUint16(0, little)
    const [first, step] = long ? [8, 20] : [2, 12]
    const entries = viewOf(read(start + first, Math.min(count, 4096) * step))
    const values = (tag: number) => {
        const found = [0]
        for (let at = 0; at + step <= entries.byteLength; at += step) {
            if (entries.getUint16(at, little) !== tag) continue
            const value = at + (long ? 12 : 8)
            found.push(entries.getUint16(at + 2, little) === 3 ? entries.getUint16(value, little) : entries.getUint32(value, little))
        }
        return Math.max(...found) || Infinity
    }
    return [values(256), values(257)]
}

/** `d` starts after the head of the file, which icons don't have. */
function bmpSize(d: Uint8Array): Size {
    const view = viewOf(d)
    return view.getUint32(0, true) === 12 ? [view.getUint16(4, true), view.getUint16(6, true)] : [Math.abs(view.getInt32(4, true)), Math.abs(view.getInt32(8, true))]
}

const isPng = (d: Uint8Array) => textAt(d, 0, 8) === "\x89PNG\r\n\x1a\n"
const pngSize = (d: Uint8Array): Size => [viewOf(d).getUint32(16), viewOf(d).getUint32(20)]

function icoSize(read: Read): Size {
    const sizes: Size[] = []
    const count = viewOf(read(4, 2)).getUint16(0, true)
    for (let i = 0; i < Math.min(count, 256); i++) {
        const d = read(viewOf(read(6 + i * 16, 16)).getUint32(12, true), 24)
        sizes.push(isPng(d) ? pngSize(d) : bmpSize(d))
    }
    return biggest(sizes)
}

/** AVIF and HEIC, where every part of the picture has a size */
function heifSize(d: Uint8Array): Size {
    const sizes: Size[] = []
    for (let at = d.indexOf(0x69); at >= 0 && at + 16 <= d.length; at = d.indexOf(0x69, at + 1)) {
        if (textAt(d, at, 4) === "ispe") sizes.push([viewOf(d).getUint32(at + 8), viewOf(d).getUint32(at + 12)])
    }
    return biggest(sizes)
}

/** JPEG XL has its size in single bits. */
function jxlSize(d: Uint8Array): Size {
    let at = 0
    if (d[0] !== 0xff) {
        const name = /jxl[cp]/.exec(textAt(d, 0, 4096))
        if (!name) return TOO_BIG
        at = name.index + (name[0] === "jxlp" ? 8 : 4)
    }
    if (d[at] !== 0xff || d[at + 1] !== 0x0a) return TOO_BIG
    let bit = (at + 2) * 8
    const bits = (count: number) => {
        let value = 0
        for (let i = 0; i < count; i++, bit++) value += ((d[bit >> 3] >> (bit & 7)) & 1) * 2 ** i
        return value
    }
    const small = bits(1) === 1
    const side = () => (small ? (bits(5) + 1) * 8 : bits([9, 13, 18, 30][bits(2)]) + 1)
    const height = side()
    const ratio = [0, 1, 1.2, 4 / 3, 1.5, 16 / 9, 1.25, 2][bits(3)]
    return [ratio ? Math.floor(height * ratio) : side(), height]
}

function webpSize(d: Uint8Array): Size | null {
    const kind = textAt(d, 12, 4)
    if (kind === "VP8X") return [1 + (d[24] | (d[25] << 8) | (d[26] << 16)), 1 + (d[27] | (d[28] << 8) | (d[29] << 16))]
    if (kind === "VP8 ") return [(d[26] | (d[27] << 8)) & 0x3fff, (d[28] | (d[29] << 8)) & 0x3fff]
    if (kind === "VP8L") return [1 + (((d[22] & 0x3f) << 8) | d[21]), 1 + (((d[24] & 0xf) << 10) | (d[23] << 2) | (d[22] >> 6))]
    return null
}

const UNITS: Record<string, number> = { in: 96, cm: 37.8, mm: 3.78, pt: 1.34, pc: 16, em: 16, rem: 16, ex: 8, ch: 8 }

/** Without empty bytes, which every second one is in some files */
const textOf = (d: Uint8Array) => new TextDecoder().decode(d.includes(0) ? d.filter((b) => b !== 0) : d)

/** The biggest size that is written anywhere it could count. So it can be too big, but not too small. */
function svgSize(text: string): Size | null {
    const tags = [...text.matchAll(/<(?:[\w-]+:)?svg\b(?:"[^"]*"|'[^']*'|[^"'>])*/g)].map((m) => m[0]).join("\n")
    // No drawing, or it comes too late in the file
    if (!tags) return /^\s*</.test(text) ? [Infinity, Infinity] : null
    // A size can be hidden in a name that stands for something else.
    if (/\b(?:width|height|viewBox)\s*=\s*(?:"[^"&]*&|'[^'&]*&)/.test(tags)) return [Infinity, Infinity]
    const rules = [...text.matchAll(/\bsvg\s*\{([^{}]*)/g)].map((m) => m[1]).join("\n")
    const size = (name: string, i: number) => {
        const written = [...`${tags}\n${rules}`.matchAll(new RegExp(`(?<![\\w-])${name}\\s*[=:]\\s*(?:["']\\s*)?\\+?([\\d.]+(?:e\\+?\\d+)?)([a-z%]*)`, "gi"))]
            .filter((m) => m[2] !== "%")
            .map((m) => Number(m[1]) * (UNITS[m[2].toLowerCase()] ?? 1) || 0)
        const boxes = [...tags.matchAll(/\bviewBox\s*=\s*["']([^"']*)/g)].map((m) => Number(m[1].trim().split(/[\s,]+/)[i + 2]) || 0)
        // The box only counts without a size.
        return Math.max(0, ...(written.length ? written : boxes))
    }
    return [size("width", 0), size("height", 1)]
}

/** Compressed SVG, only as much of it as is needed */
function unpacked(d: Uint8Array): Uint8Array {
    const unzip = new Gio.ZlibDecompressor({ format: Gio.ZlibCompressorFormat.GZIP })
    const stream = new Gio.ConverterInputStream({ baseStream: Gio.MemoryInputStream.new_from_bytes(new GLib.Bytes(d)), converter: unzip })
    const parts: number[] = []
    try {
        while (parts.length < HEAD / 4) {
            const part = stream.read_bytes(65536, null).toArray()
            if (!part.length) break
            for (const byte of part) parts.push(byte)
        }
    } catch {
        // The rest of the file is missing here.
    }
    return Uint8Array.from(parts)
}

/** Null when it isn't known here. GTK can't be asked, because for some kinds it loads the whole picture to find out. */
function sizeOf(read: Read): Size | null {
    const d = read(0, HEAD)
    const start = textAt(d, 0, 12)
    if (isPng(d)) return pngSize(d)
    if (d[0] === 0xff && d[1] === 0xd8) return jpegSize(read)
    if (/^GIF8[79]a/.test(start)) return [viewOf(d).getUint16(6, true), viewOf(d).getUint16(8, true)]
    if (/^RIFF[^]{4}WEBP/.test(start)) return webpSize(d) ?? TOO_BIG
    if (/^(II[*+]\0|MM\0[*+])/.test(start)) return tiffSize(read)
    if (start.startsWith("BM")) return bmpSize(d.subarray(14))
    if (/^\0\0[\x01\x02]\0/.test(start)) return icoSize(read)
    if (/^[^]{4}ftyp/.test(start)) return heifSize(d)
    if (/^(\xff\n|\0\0\0\fJXL )/.test(start)) return jxlSize(d)
    if (start.startsWith("qoif")) return [viewOf(d).getUint32(4), viewOf(d).getUint32(8)]
    const text = textOf(d[0] === 0x1f && d[1] === 0x8b ? unpacked(d) : d)
    const beginning = text.slice(0, 4000)
    const pixels = beginning.match(/^P[1-7]\s(?:\s*#[^\n]*\n|\s)*(?:WIDTH\s+)?(\d+)\s+(?:HEIGHT\s+)?(\d+)/) ?? (/XPM/.test(beginning) && beginning.match(/"\s*(\d+)\s+(\d+)\s+\d+\s+\d+/))
    return pixels ? [Number(pixels[1]), Number(pixels[2])] : svgSize(text)
}

/** Whether something isn't too big to be shown as a picture. Not for kinds that aren't known here, because nobody can tell. */
function fitsFrom(read: Read): boolean {
    try {
        const size = sizeOf(read)
        return !!size && size[0] * size[1] <= MAX_PIXELS && Math.max(...size) <= MAX_SIDE
    } catch {
        // Ends too early
        return false
    }
}

export const fits = (data: Uint8Array) => fitsFrom((at, length) => data.subarray(at, at + length))

export function fileFits(path: string): boolean {
    const stream = Gio.File.new_for_path(path).read(null)
    try {
        const head = stream.read_bytes(HEAD, null).toArray()
        return fitsFrom((at, length) => {
            if (at + length <= head.length || at === 0) return head.subarray(at, at + length)
            stream.seek(at, GLib.SeekType.SET, null)
            return stream.read_bytes(length, null).toArray()
        })
    } finally {
        stream.close(null)
    }
}
