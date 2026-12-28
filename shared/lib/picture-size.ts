// How big a picture says it is, from its first bytes. A small file can say that it's huge. Loading it would then take all
// memory, or stop the whole shell in a way that can't be caught, and it would do so again at every start.
import Gio from "gi://Gio"

/** Far enough for photos with a lot of notes before the size */
const HEAD = 1024 * 1024
/** Phones make photos of 200 million pixels. */
const MAX_PIXELS = 225e6
const MAX_SIDE = 65535

type Size = [width: number, height: number]

const textAt = (d: Uint8Array, at: number, length: number) => String.fromCharCode(...d.subarray(at, at + length))

function jpegSize(d: Uint8Array): Size | null {
    let at = 2
    while (at + 9 < d.length) {
        if (d[at] !== 0xff) return null
        const kind = d[at + 1]
        // Parts without a length, and filling
        if (kind === 0xff) at++
        else if (kind === 0x01 || (kind >= 0xd0 && kind <= 0xd8)) at += 2
        else if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) {
            return [(d[at + 7] << 8) | d[at + 8], (d[at + 5] << 8) | d[at + 6]]
        } else at += 2 + ((d[at + 2] << 8) | d[at + 3])
    }
    return null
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

/** Null when it isn't known here. */
function sizeOf(d: Uint8Array): Size | null {
    const view = new DataView(d.buffer, d.byteOffset, d.byteLength)
    if (d.length > 32) {
        if (textAt(d, 0, 8) === "\x89PNG\r\n\x1a\n") return [view.getUint32(16), view.getUint32(20)]
        if (d[0] === 0xff && d[1] === 0xd8) return jpegSize(d)
        if (/^GIF8[79]a$/.test(textAt(d, 0, 6))) return [view.getUint16(6, true), view.getUint16(8, true)]
        if (textAt(d, 0, 4) === "RIFF" && textAt(d, 8, 4) === "WEBP") return webpSize(d)
    }
    return svgSize(textOf(d))
}

/** Whether a picture isn't too big to be shown. `unknown` is the answer for other kinds of files. */
export function fits(data: Uint8Array, unknown = true): boolean {
    const size = sizeOf(data)
    return size ? size[0] * size[1] <= MAX_PIXELS && Math.max(...size) <= MAX_SIDE : unknown
}

export function headOf(path: string): Uint8Array {
    const stream = Gio.File.new_for_path(path).read(null)
    try {
        return stream.read_bytes(HEAD, null).toArray()
    } finally {
        stream.close(null)
    }
}
