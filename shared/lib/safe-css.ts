// Styles may come from other people. CSS can't run anything, but GTK fetches every address in url(),
// also from the internet, hangs on devices and pipes, and crashes when too many brackets are inside of each other.
import GLib from "gi://GLib"
import { cssUrl, isPicture, localPath } from "./image"
import { fits } from "./picture-size"

const STRING = `"(?:\\\\[\\s\\S]|[^"\\\\\\n\\r\\f])*"?|'(?:\\\\[\\s\\S]|[^'\\\\\\n\\r\\f])*'?`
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

const unescape = (text: string) =>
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
        return picture && fits(picture, false) ? `url("${clean}")` : null
    }
    if (/^resource:\/\/\//i.test(address)) return `url("${address.replace(/["\\\n\r\f]/g, "")}")`
    if (!/^file:\/\/\//i.test(address)) return null
    const path = localPath(address)
    return isPicture(path) ? cssUrl(path) : null
}

/**
 * Removes everything that loads something else than a picture from this PC. What is removed always leaves something
 * behind, or the parts around it could become a new address.
 */
export function safeCss(css: string, onProblem: (text: string) => void): string {
    const inside: string[] = []
    let deepest = 0
    const safe = css.replace(TOKENS, (...args) => {
        const match = args[0] as string
        const { quoted, plain, broken, imported, escape, open, close } = args.at(-1) as Record<string, string | undefined>
        const address = quoted !== undefined ? unescape(quoted.replace(/^["']|["']$/g, "")) : plain?.trim()
        if (address !== undefined) {
            const url = allowed(address)
            if (!url) onProblem(`Not a picture on this PC, or too big. It needs the full path, like file:///home/you/picture.png: ${address.slice(0, 80)}`)
            return url ?? "none"
        }
        if (imported) {
            onProblem("@import isn't supported, add the other file as a style of its own")
            return " "
        }
        if (escape) {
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
    if (deepest <= MAX_DEPTH) return safe
    onProblem("Too many brackets are inside of each other, or not closed, so this style isn't used")
    return ""
}
