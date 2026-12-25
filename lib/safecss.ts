// Styles may come from other people. CSS can't run anything, but GTK fetches every address in url(),
// also from the internet, and hangs on devices and pipes.
import { cssUrl, isPicture, localPath } from "./image"

const STRING = `"(?:\\\\[\\s\\S]|[^"\\\\\\n\\r\\f])*"?|'(?:\\\\[\\s\\S]|[^'\\\\\\n\\r\\f])*'?`
const TOKENS = new RegExp(
    [
        "\\/\\*[\\s\\S]*?(?:\\*\\/|$)",
        `(?<![\\w-])url\\(\\s*(?<quoted>${STRING})\\s*\\)`,
        `(?<![\\w-])url\\(\\s*(?<plain>[^\\s"'()\\\\]*)\\s*\\)`,
        "(?<![\\w-])(?<broken>url)\\(",
        "(?<imported>@import)\\b[^;]*;?",
        STRING,
        "(?<escape>\\\\)",
    ].join("|"),
    "gi",
)

const unescape = (text: string) =>
    text
        .replace(/\\([0-9a-f]{1,6})\s?/gi, (_, code) => String.fromCodePoint(Math.min(parseInt(code, 16), 0x10ffff)))
        .replace(/\\\r?\n/g, "")
        .replace(/\\(.)/g, "$1")

/** Address to load, or null when it isn't a picture on this PC. */
function allowed(address: string): string | null {
    if (/^(data:image\/|resource:\/\/\/)/i.test(address)) return `url("${address.replace(/["\\\n\r\f]/g, "")}")`
    if (!/^file:\/\/\//i.test(address)) return null
    const path = localPath(address)
    return isPicture(path) ? cssUrl(path) : null
}

/** Removes everything that loads something else than a picture from this PC. */
export function safeCss(css: string, onProblem: (text: string) => void): string {
    return css.replace(TOKENS, (...args) => {
        const match = args[0] as string
        const { quoted, plain, broken, imported, escape } = args.at(-1) as Record<string, string | undefined>
        const address = quoted !== undefined ? unescape(quoted.replace(/^["']|["']$/g, "")) : plain
        if (address !== undefined) {
            const url = allowed(address)
            if (!url) onProblem(`Not a picture on this PC, needs the full path like file:///home/you/picture.png: ${address.slice(0, 80)}`)
            return url ?? "none"
        }
        if (imported) {
            onProblem("@import isn't supported, add the other file as a style of its own")
            return ""
        }
        if (escape) {
            onProblem("A \\ only works inside quotes")
            return " "
        }
        if (broken) {
            onProblem("url() is missing a quote or a bracket")
            return "none("
        }
        return match
    })
}
