// Shared styles may come from other people. CSS can't run anything, but GTK fetches every address in url(),
// also from the internet, hangs on devices and pipes, and crashes when too many brackets are inside of each other.
// Your own styles may do more, see own-css.ts.
import GLib from "gi://GLib"
import { cssUrl, isPicture, localPath } from "./image"
import { fits } from "./picture-size"

export const STRING = `"(?:\\\\[\\s\\S]|[^"\\\\\\n\\r\\f])*"?|'(?:\\\\[\\s\\S]|[^'\\\\\\n\\r\\f])*'?`
const TOKENS = new RegExp(
    [
        "\\/\\*[\\s\\S]*?(?:\\*\\/|$)",
        `(?<![\\w-])url\\(\\s*(?<quoted>${STRING})\\s*\\)`,
        `(?<![\\w-])url\\(\\s*(?<plain>(?:[^\\s"'()\\\\]+\\s*)?)\\)`,
        "(?<![\\w-])(?<broken>url)\\(",
        "(?<imported>@import)\\b[^;]*;?",
        STRING,
        "(?<escape>\\\\)",
        "(?<open>[({[])",
        "(?<close>[)}\\]])",
    ].join("|"),
    "gi",
)

const CLOSING: Record<string, string> = { "(": ")", "{": "}", "[": "]" }
const MAX_DEPTH = 100

export const unescape = (text: string) =>
    text
        .replace(/\\([0-9a-f]{1,6})\s?/gi, (_, code) => String.fromCodePoint(Math.min(parseInt(code, 16), 0x10ffff)))
        .replace(/\\\r?\n/g, "")
        .replace(/\\(.)/g, "$1")

/** The picture that is written into an address itself */
function pictureIn(address: string): Uint8Array | null {
    const [, base64, content] = address.match(/^data:image\/[^,;]*(?:;(?!base64,)[^,;]*)*(;base64)?,([\s\S]*)$/i) ?? []
    if (!content) return null
    try {
        const bytes = GLib.uri_unescape_bytes(content, -1, null).toArray()
        return base64 ? GLib.base64_decode(new TextDecoder().decode(bytes)) : bytes
    } catch {
        return null
    }
}

/** Address to load, or null when it isn't a picture on this PC. */
function allowed(address: string): string | null {
    if (/^data:/i.test(address)) {
        const clean = address.replace(/["\\\n\r\f]/g, "")
        const picture = pictureIn(clean)
        return picture && fits(picture) ? `url("${clean}")` : null
    }
    if (/^resource:\/\/\//i.test(address)) return `url("${address.replace(/["\\\n\r\f]/g, "")}")`
    if (!/^file:\/\/\//i.test(address)) return null
    const path = localPath(address)
    return isPicture(path) ? cssUrl(path) : null
}

const PARTS = new RegExp(`/\\*[\\s\\S]*?(?:\\*/|$)|${STRING}|::(?=[a-z])`, "gi")
/** GTK forgets what is before a double colon, so `.clock::hover` would be everything under the mouse. It only knows single ones. */
export const singleColons = (css: string) => css.replace(PARTS, (part) => (part === "::" ? ":" : part))

type Rules = {
    /** What to write instead of an address, null = nothing */
    load: (address: string) => string | null
    /** Whether a \ may be outside of quotes */
    escapes: boolean
    onImport: string
    onProblem: (text: string) => void
}

/** What is removed always leaves something behind, or the parts around it could become a new address. */
export function filterCss(css: string, { load, escapes, onImport, onProblem }: Rules): string {
    const inside: string[] = []
    let deepest = 0
    const filtered = css.replace(TOKENS, (...args) => {
        const match = args[0] as string
        const { quoted, plain, broken, imported, escape, open, close } = args.at(-1) as Record<string, string | undefined>
        const address = quoted !== undefined ? unescape(quoted.replace(/^["']|["']$/g, "")) : plain?.trim()
        if (address !== undefined) return load(address) ?? "none"
        if (imported) {
            onProblem(onImport)
            return " "
        }
        if (escape && !escapes) {
            onProblem("A \\ only works inside quotes")
            return " "
        }
        if (broken) {
            onProblem("url() is missing a quote or a bracket")
            inside.push(")")
            return "none("
        }
        if (open) deepest = Math.max(deepest, inside.push(CLOSING[open]))
        else if (close && close === inside.at(-1)) inside.pop()
        return match
    })
    if (deepest <= MAX_DEPTH) return filtered
    onProblem("Too many brackets are inside of each other, or not closed, so this style isn't used")
    return ""
}

/** Removes everything that loads something else than a picture from this PC. */
export const safeCss = (css: string, onProblem: (text: string) => void) =>
    filterCss(css, {
        load(address) {
            const url = allowed(address)
            if (/^https?:/i.test(address)) onProblem(`Only your own styles can use something from the web: ${address.slice(0, 80)}`)
            else if (!url) onProblem(`Not a picture on this PC, or too big. It needs the full path, like file:///home/you/picture.png: ${address.slice(0, 80)}`)
            return url
        },
        escapes: false,
        onImport: "@import only works in your own styles",
        onProblem,
    })
