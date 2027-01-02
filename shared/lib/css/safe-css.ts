// Styles can't run anything, but GTK loads every address in url() and @import, also from the internet, and hangs or crashes
// with some others. Styles of themes may come from other people, so they only load pictures of their theme: safeCss() takes
// out every other way to name a file, and pictures can also be written into the style itself. Your own ones may do more, see own-css.ts.
// GTK has the last word: gtkProblem() looks at what it understood before a style is used.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { fits } from "../pictures/picture-size"

export const STRING = `"(?:\\\\[\\s\\S]|[^"\\\\\\n\\r\\f])*"?|'(?:\\\\[\\s\\S]|[^'\\\\\\n\\r\\f])*'?`
const TOKENS = new RegExp(
    [
        "\\/\\*[\\s\\S]*?(?:\\*\\/|$)",
        `(?<![\\w-])url\\(\\s*(?<quoted>${STRING})\\s*\\)`,
        `(?<![\\w-])url\\(\\s*(?<plain>(?:[^\\s"'()\\\\]+\\s*)?)\\)`,
        "(?<![\\w-])(?<broken>url)\\(",
        "(?<imported>@import)\\b[^;]*;?",
        STRING,
    ].join("|"),
    "gi",
)

const MAX_DEPTH = 100
const MAX_SELECTOR = 5000

export const unescape = (text: string) =>
    text
        .replace(/\\([0-9a-f]{1,6})\s?/gi, (_, code) => String.fromCodePoint(Math.min(parseInt(code, 16), 0x10ffff)))
        .replace(/\\\r?\n/g, "")
        .replace(/\\(.)/g, "$1")

const PICTURE_STARTS: [RegExp, string][] = [
    [/^\x89PNG\r\n\x1a\n/, "png"],
    [/^\xff\xd8\xff/, "jpeg"],
    [/^GIF8[79]a/, "gif"],
    [/^RIFF[^]{4}WEBP/, "webp"],
]

/**
 * A picture that is written into an address itself, written anew, or null. Drawings (SVG) can name other files, so only
 * kinds that are nothing but a picture are used.
 */
function pictureIn(address: string): string | null {
    const [, base64, content] = address.match(/^data:image\/[^,;]*(?:;(?!base64,)[^,;]*)*(;base64)?,([\s\S]*)$/i) ?? []
    if (!content) return null
    try {
        const decoded = GLib.uri_unescape_bytes(content, -1, null).toArray()
        const bytes = base64 ? GLib.base64_decode(new TextDecoder().decode(decoded)) : decoded
        const start = String.fromCharCode(...bytes.subarray(0, 12))
        const kind = PICTURE_STARTS.find(([pattern]) => pattern.test(start))?.[1]
        return kind && fits(bytes) ? `url("data:image/${kind};base64,${GLib.base64_encode(bytes)}")` : null
    } catch {
        return null
    }
}

/** Keeps the lines, so that the numbers of the lines in problems stay right. */
export const linesOf = (text: string) => text.replace(/[^\n]/g, "")

const PARTS = new RegExp(`/\\*[\\s\\S]*?(?:\\*/|$)|${STRING}|::(?=[a-z])`, "gi")
/** GTK forgets what is before a double colon, so `.clock::hover` would be everything under the mouse. It only knows single ones. */
export const singleColons = (css: string) => css.replace(PARTS, (part) => (part === "::" ? ":" : part))

/** Without comments and signs that can't be seen. Every step leaves a space, or the parts around it could become something new. */
const tidied = (css: string) =>
    css
        .replace(/\r\n?|\f/g, "\n")
        .replace(/[^\P{Cc}\n\t]|\ufeff/gu, " ")
        .replace(PARTS, (part) => (part.startsWith("/*") ? ` ${linesOf(part)}` : part))

/** Parts that are done. Nothing else can look like their place, because `tidied` leaves no such signs. */
function places() {
    const done: string[] = []
    return {
        add: (text: string) => `\u0001${done.push(text) - 1}\u0001`,
        without: (css: string) => css.replace(/\u0001\d+\u0001/g, ""),
        fill: (css: string) => css.replace(/\u0001(\d+)\u0001/g, (_, i) => done[Number(i)]),
    }
}

/** Anywhere, also in quotes. So it doesn't matter whether quotes and comments are read here like GTK reads them. */
const LOADS = /url\s*\(|@\s*import/i
const UNCLEAR = "This style isn't used, because the shell can't tell which file it names"

type Rules = {
    /** What to write instead of an address, null = nothing */
    load: (address: string) => string | null
    onProblem: (text: string) => void
}

/** For your own styles: goes through all addresses, and makes sure that there are no others. */
export function withAddresses(css: string, { load, onProblem }: Rules): string {
    const addresses = places()
    const filled = tidied(css).replace(TOKENS, (...args) => {
        const { quoted, plain, broken, imported } = args.at(-1) as Record<string, string | undefined>
        const address = quoted !== undefined ? unescape(quoted.replace(/^["']|["']$/g, "")) : plain?.trim()
        if (address !== undefined) {
            const url = load(address)
            return (url === null ? "none" : addresses.add(url)) + linesOf(args[0])
        }
        if (imported) onProblem("The shell can't read your @import. Write the address in quotes and a ; at the end")
        if (broken) onProblem("You forgot a quote or a bracket in url()")
        return imported ? ` ${linesOf(args[0])}` : broken ? "none(" : args[0]
    })
    const rest = addresses.without(filled)
    if (LOADS.test(rest) || LOADS.test(unescape(rest))) {
        onProblem(UNCLEAR)
        return ""
    }
    return addresses.fill(withinLimits(filled, onProblem))
}

const MAX_SHARED = 300 * 1024
const ANY_URL = new RegExp(`url\\s*\\((?:\\s*(?:(?<quoted>${STRING})|(?<plain>[^\\s"'()]+))\\s*\\))?`, "gi")

/**
 * Leaves nothing that could load a file, from this PC or the web. Only a theme that you allowed has `load`, which gives url() of a
 * picture in its own folder, or null.
 */
export function safeCss(css: string, onProblem: (text: string) => void, load?: Rules["load"]): string {
    const pictures = places()
    let safe = tidied(css)
    if (safe.includes("\\")) onProblem("You can only use \\ in styles for all themes")
    safe = safe.replace(/\\/g, " ")
    if (/@\s*import/i.test(safe)) onProblem("You can only use @import in styles for all themes")
    safe = safe.replace(/@\s*import[^;{}\n]*;?/gi, " ")
    safe = safe.replace(ANY_URL, (...args) => {
        const { quoted, plain } = args.at(-1) as Record<string, string | undefined>
        const address = quoted?.replace(/^["']|["']$/g, "") ?? plain ?? ""
        const picture = /^data:/i.test(address) ? pictureIn(address) : (load?.(address) ?? null)
        if (!picture) {
            const what = address.slice(0, 60) || "url()"
            onProblem(`A theme can only use PNG, JPEG, GIF and WebP pictures from its own folder: ${what}`)
            return `none${linesOf(args[0])}`
        }
        return pictures.add(picture) + linesOf(args[0])
    })
    // Colors made of other colors can take forever, also with parts in several styles.
    safe = safe.replace(/@define-color\b[^;{}]*?@[^;{}]*;?/gi, (rule) => {
        onProblem(`You can't make a color from other @colors in styles of a theme. Use var(--primary) and such: ${rule.slice(0, 60)}`)
        return ` ${linesOf(rule)}`
    })
    const rest = pictures.without(safe)
    if (LOADS.test(rest) || rest.includes("\\")) {
        onProblem(UNCLEAR)
        return ""
    }
    if (safe.length > MAX_SHARED) {
        onProblem(`This style isn't used, because styles of a theme can only have ${MAX_SHARED / 1024} KB without their pictures`)
        return ""
    }
    return pictures.fill(withinLimits(safe, onProblem))
}

/** Without what GTK crashes with */
function withinLimits(css: string, onProblem: (text: string) => void) {
    let depth = 0
    let deepest = 0
    let longest = 0
    let start = 0
    const text = css.replace(PARTS, (part) => (part === "::" ? part : " ".repeat(part.length)))
    for (let i = 0; i < text.length; i++) {
        const c = text[i]
        if (c === "(" || c === "{" || c === "[") deepest = Math.max(deepest, ++depth)
        else if (c === ")" || c === "}" || c === "]") depth = Math.max(0, depth - 1)
        if (c === "{") longest = Math.max(longest, i - start)
        if (c === "{" || c === "}" || c === "," || c === ";") start = i + 1
    }
    if (deepest > MAX_DEPTH) onProblem("This style isn't used, because too many brackets are inside of each other. Check if you closed all of them")
    else if (longest > MAX_SELECTOR) onProblem("This style isn't used, because one of its selectors is much too long")
    else return css
    return ""
}

/** In pixels, for which GTK needs no time and memory that you would notice */
const LIMITS: [RegExp, number][] = [
    [/\bblur\(([^()]|\([^()]*\))*\)|(?:box|text|icon)-shadow:[^;}]*/g, 500],
    [/font-size:[^;}]*/g, 1000],
    [/[^]+/g, 10000],
]
const LENGTH = /(\d+(?:\.\d+)?(?:e[+-]?\d+)?)(px|pt|pc|in|cm|mm|em|ex|rem)\b/gi
const IN_PIXELS: Record<string, number> = { px: 1, pt: 1.34, pc: 16, in: 96, cm: 37.8, mm: 3.78, em: 16, ex: 8, rem: 16 }

/** In degrees. The hands of a clock get to half of it. */
const MAX_TURN = 1e6
const MAX_CURVE = 10
const numbersIn = (text: string) => (text.match(/\d+(\.\d+)?(e[+-]?\d+)?/gi) ?? []).map(Number)

/**
 * Without variables that only GTK would fill in, because nobody knows with what: another style can say so. In your own styles
 * they are only left out where GTK could crash.
 */
export function withoutUnknownVars(css: string, isShared: boolean, isKnown: (name: string) => boolean): string {
    if (!/var\s*\(/i.test(css)) return css
    return css
        .split(/([;{}])/)
        .map((line) => {
            const vars = line.match(/(?<![\w-])var\s*\([^,)]*/gi) ?? []
            const unknown = vars.some((v) => !isKnown(v.slice(v.indexOf("(") + 1).trim().replace(/^--/, "")))
            return unknown && (isShared || /rotate|skew|matrix|cubic-bezier/i.test(line)) ? linesOf(line) : line
        })
        .join("")
}

/**
 * What is wrong with a style after GTK has read it, or "". It writes calc() as its result.
 * `files` are the addresses of the pictures that a shared one may load.
 */
export function gtkProblem(css: string, isShared: boolean, files: string[] = []): string {
    const provider = new Gtk.CssProvider()
    // Without this it writes all mistakes into the log. They are shown when the style is really loaded.
    provider.connect("parsing-error", () => {})
    const isFine = (address: string) => (isShared ? files.includes(address) || /^data:image\/(png|jpeg|gif|webp);base64,/.test(address) : /^(file:\/\/\/|data:|resource:)/i.test(address))
    provider.load_from_string(css.replace(/url\("([^"]*)"\)/g, (all, address) => (isFine(address) ? "linear-gradient(red, red)" : all)))
    const understood = provider.to_string()
    for (const [, address] of understood.matchAll(/url\(\s*["']?([^"')]*)/gi)) {
        if (address && !isFine(address)) return `This style isn't used, because GTK would load ${address.slice(0, 80)}`
    }
    // Newer versions don't write the address of a picture, but only "none" with a comment. The ones that may be there aren't in here anymore.
    if (/none \/\*/.test(understood)) return "This style isn't used, because GTK would load a picture that the shell doesn't know"
    const text = understood.replace(/url\("[^"]*"\)/g, "none")
    // GTK crashes when it has to turn something by a number without an end, such as one that was divided by 0. Very big
    // numbers and curves that go very far get there too.
    for (const [turn] of text.matchAll(/\b(?:rotate|skew|matrix)[^;{}]*/gi)) {
        if (/\b(infinite|nan)\b/i.test(turn) || numbersIn(turn).some((n) => n > MAX_TURN)) return "This style isn't used, because something in it turns too far. Check if you divide by 0"
    }
    for (const [curve] of text.matchAll(/cubic-bezier\([^)]*/gi)) {
        if (numbersIn(curve).some((n) => !(n <= MAX_CURVE))) return `This style isn't used, because the numbers in cubic-bezier() can only go up to ${MAX_CURVE}`
    }
    if (!isShared) return ""
    for (const [where, most] of LIMITS) {
        for (const [part] of text.matchAll(where)) {
            for (const [all, value, unit] of part.matchAll(LENGTH)) {
                if (Number(value) * IN_PIXELS[unit.toLowerCase()] > most) return `${all} is more than a style of a theme may use here, so it isn't used`
            }
        }
    }
    if ([...text.matchAll(/filter:[^;}]*/g)].some(([part]) => part.split("(").length > 40)) return "This style isn't used, because one element has too many filters"
    return ""
}
