// Text that anybody can send you: messages in notifications, names of songs and titles of web pages. GTK takes minutes for
// a text with very many lines, and a text can ask for letters that are bigger than the screen. Both would freeze the shell.
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import { ellipsize } from "./util"

/** For names and titles */
export const oneLine = (text: string | null | undefined, max = 300) =>
    ellipsize((text ?? "").slice(0, max * 4).replace(/\s+/g, " ").trim(), max)

const MAX_LETTERS = 2000
const MAX_LINES = 40
/** Tags in each other. Every <big> is bigger than the one around it. */
const MAX_DEPTH = 6

const TAGS = ["b", "i", "u", "s", "tt", "big", "small", "sub", "sup", "span"]
const SPAN = /^(color|foreground|fgcolor|background|bgcolor|alpha|fgalpha|bgalpha|weight|font_weight|style|font_style|variant|underline|underline_color|strikethrough|strikethrough_color|face|font_family)$/
const SIZE = /^(x{0,2}-?(small|large)|medium|smaller|larger)$/

const TOKENS = /<(?<end>\/?)(?<tag>[a-z]+)(?<attributes>(?:\s+[a-z_-]+\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*)\s*\/?>|&(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[\da-f]{1,6});|[^<&]+|[<&]/gi
const ATTRIBUTES = /([a-z_-]+)\s*=\s*("[^"]*"|'[^']*')/gi

/** Whether "&#65;" stands for something that can be in a text */
function isLetter(token: string) {
    const [, hex, decimal] = token.match(/^&#(?:x([\da-f]+)|(\d+));$/i) ?? []
    if (!hex && !decimal) return true
    const code = hex ? parseInt(hex, 16) : Number(decimal)
    return code <= 0x10ffff && /^[^\p{Cc}\p{Cs}\p{Cn}]$|^[\t\n]$/u.test(String.fromCodePoint(code))
}

const spanAttributes = (text: string) =>
    [...text.matchAll(ATTRIBUTES)]
        .filter(([, name, value]) => SPAN.test(name) || (/^(font_)?size$/.test(name) && SIZE.test(value.slice(1, -1))))
        .map(([, name, value]) => ` ${name}=${value}`)
        .join("")

/**
 * Text with simple tags such as <b>, as notifications have it. Links stay as text, because the notification itself is what
 * you click. The result can always be shown.
 */
export function simpleMarkup(text: string | null | undefined): string {
    const open: string[] = []
    let out = ""
    let letters = MAX_LETTERS
    let lines = MAX_LINES
    let isCut = false
    /** The same without tags, for when a color or so has a value that doesn't exist */
    let plain = ""
    const add = (part: string) => {
        const all = part.split("\n")
        const fits = all.slice(0, lines).join("\n").slice(0, letters)
        lines -= all.length - 1
        letters -= fits.length
        const escaped = GLib.markup_escape_text(fits, -1)
        plain += escaped
        out += escaped
        if (fits.length < part.length) isCut = true
    }
    for (const { 0: token, groups } of (text ?? "").slice(0, MAX_LETTERS * 10).matchAll(TOKENS)) {
        if (lines <= 0 || letters <= 0) isCut = true
        if (isCut) break
        const tag = groups?.tag?.toLowerCase()
        if (tag === "br") add("\n")
        else if (tag === "a" || tag === "img") continue
        else if (tag && TAGS.includes(tag)) {
            if (groups!.end) {
                if (!open.includes(tag)) continue
                for (let last = ""; last !== tag; ) out += `</${(last = open.pop()!)}>`
            } else if (open.length < MAX_DEPTH) {
                open.push(tag)
                out += `<${tag}${tag === "span" ? spanAttributes(groups!.attributes) : ""}>`
            }
        } else if (token.length > 1 && token.startsWith("&")) {
            if (!isLetter(token)) continue
            out += token
            plain += token
            letters--
        } else add(token)
    }
    if (isCut) {
        out += "…"
        plain += "…"
    }
    out += open.reverse().map((tag) => `</${tag}>`).join("")
    try {
        Pango.parse_markup(out, -1, "\0")
        return out
    } catch {
        return plain
    }
}
