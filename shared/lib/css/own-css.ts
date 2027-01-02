// Your own styles may use everything: pictures, fonts and other styles, from this PC and from the web. GTK would load
// addresses itself while it draws, which stops the whole shell for as long as the web takes, and it doesn't know @font-face.
// So everything is read here, and what is on the web is only used after it was downloaded, see web-files.ts.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { cssUrl, localPath } from "../pictures/image"
import { linesOf, STRING, unescape, withAddresses } from "./safe-css"
import { expandHome, readText } from "../util"
import { WebFile, WebKind, webFilePath } from "./web-files"

/** `family` is the name that the style uses for the font. */
export type FontFile = { path: string; family: string }

type Found = {
    web: WebFile[]
    fonts: FontFile[]
    onProblem: (text: string) => void
    /** Styles of themes can't import others. Somebody else may have written them, and any file could be called a style. */
    noImports?: boolean
}

const MAX_STYLE = 5 * 1024 * 1024
const MAX_IMPORTS = 50

const SKIP = `(?<skip>\\/\\*[\\s\\S]*?(?:\\*\\/|$)`
const URL_PART = `url\\(\\s*(?:(?<quoted>${STRING})|(?<plain>[^\\s"'()\\\\]+))\\s*\\)`
const ESCAPES = new RegExp(`${SKIP}|${STRING})|\\\\(?:(?<code>[0-9a-f]{1,6})\\s?|(?<letter>[g-z]))`, "gi")
const ADDRESSES = new RegExp(
    `${SKIP})|@import\\s*(?:${URL_PART.replace("<quoted>", "<quoted1>").replace("<plain>", "<plain1>")}|(?<text>"[^"\\n]*"|'[^'\\n]*'))(?<when>[^;{}]*)(?:;|$)|(?<![\\w-])${URL_PART}|(?<other>${STRING})`,
    "gi",
)
/** Its quotes have to be closed. With STRING, which may also end without one, an unfinished rule would take forever. */
const FONTS = new RegExp(`${SKIP}|${STRING})|@font-face\\s*\\{(?<body>(?:"[^"\\n]*"|'[^'\\n]*'|[^"'{}])*)\\}`, "gi")
const URLS = new RegExp(URL_PART, "gi")

const isWeb = (address: string) => /^https?:\/\//i.test(address)
const textOf = (quoted?: string, plain?: string) => (quoted !== undefined ? unescape(quoted.replace(/^["']|["']$/g, "")) : (plain ?? ""))
const written = (address: string) => `url("${address.replace(/["\\\n\r\f]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`)}")`
const inOneLine = (css: string) => css.replace(/\\\r?\n/g, "").replace(/[\r\n]+/g, " ")

/** Letters can be written as numbers, and an address that is written like that has to be found too. */
const plainLetters = (css: string) =>
    css.replace(ESCAPES, (...args) => {
        const { code, letter } = args.at(-1) as Record<string, string | undefined>
        const char = letter ?? (code && String.fromCodePoint(Math.min(parseInt(code, 16), 0x10ffff)))
        return char && /[a-z]/i.test(char) ? char : args[0]
    })

function isFile(path: string) {
    try {
        // Devices and pipes would stop the shell.
        const info = Gio.File.new_for_path(path).query_info("standard::type", Gio.FileQueryInfoFlags.NONE, null)
        return info.get_file_type() === Gio.FileType.REGULAR
    } catch {
        return false
    }
}

/** The whole address of something that is written in the style at `base`, "" when it can't be loaded. */
function resolved(address: string, base: string, onProblem: Found["onProblem"]) {
    if (/^(data|resource):/i.test(address)) return address
    let full = address
    if (address.startsWith("~/") || (address.startsWith("/") && !address.startsWith("//") && !isWeb(base))) {
        full = GLib.filename_to_uri(expandHome(address), null)
    } else if (!/^(https?|file):/i.test(address)) {
        try {
            full = GLib.Uri.resolve_relative(base, address, GLib.UriFlags.PARSE_RELAXED | GLib.UriFlags.ENCODED)
        } catch {
            full = ""
        }
    }
    if (/^file:/i.test(full) ? !isWeb(base) : isWeb(full)) return full
    onProblem(`You can't load this address: ${address.slice(0, 80)}`)
    return ""
}

/** Path of a file, null when it isn't there. What is missing from the web is noted. */
function fileAt(address: string, kind: WebKind, found: Found): string | null {
    if (isWeb(address)) {
        if (!found.web.some((f) => f.address === address)) found.web.push({ address, kind })
        const path = webFilePath(address)
        return isFile(path) ? path : null
    }
    const path = localPath(address)
    if (path && isFile(path)) return path
    found.onProblem(`This file doesn't exist: ${path ?? address.slice(0, 80)}`)
    return null
}

/** Puts imported styles in the place of their @import, and makes all addresses whole. */
function withImports(css: string, base: string, found: Found, open: string[], count: { left: number }): string {
    return plainLetters(css).replace(ADDRESSES, (...args) => {
        const match = args[0] as string
        const { skip, other, quoted1, plain1, text, when, quoted, plain } = args.at(-1) as Record<string, string | undefined>
        if (skip !== undefined || other !== undefined) return match
        if (when === undefined) {
            const address = resolved(textOf(quoted, plain), base, found.onProblem)
            return address ? written(address) : "none"
        }
        const lines = linesOf(match)
        if (found.noImports) {
            found.onProblem("The styles of a theme can't import other styles")
            return lines
        }
        const address = resolved(textOf(quoted1 ?? text, plain1), base, found.onProblem)
        // A style that brings in itself would never end.
        if (!address || open.includes(address)) return lines
        if (count.left-- <= 0) {
            found.onProblem(`You can't import more than ${MAX_IMPORTS} styles`)
            return lines
        }
        const path = fileAt(address, "style", found)
        const imported = path && Gio.File.new_for_path(path).query_info("standard::size", 0, null).get_size() <= MAX_STYLE ? readText(path) : null
        if (imported === null) return lines
        const inner = inOneLine(withImports(imported, address, found, [...open, address], count))
        return `${when.trim() ? `@media ${when.trim()} { ${inner} }` : inner}${lines}`
    })
}

/** Takes the fonts out, because GTK has no @font-face. */
function withoutFonts(css: string, found: Found) {
    return css.replace(FONTS, (...args) => {
        const { body } = args.at(-1) as Record<string, string | undefined>
        if (body === undefined) return args[0]
        const family = textOf(body.match(new RegExp(`font-family\\s*:\\s*(${STRING}|[^;"']+)`, "i"))?.[1].trim())
        // There can be several kinds of the same font, and one is enough.
        const address = [...body.matchAll(URLS)].map((m) => textOf(m.groups!.quoted, m.groups!.plain)).find((a) => /^(https?|file):/i.test(a))
        const path = address ? fileAt(address, "font", found) : null
        if (path) found.fonts.push({ path, family })
        else if (!address) found.onProblem("Add a url() with a font file to your @font-face")
        return linesOf(args[0])
    })
}

/**
 * The style without imports and fonts, and with other addresses, so that it works in the folder of a theme. `take` gets the path of
 * everything that it uses, and says what to write instead. Null leaves it out. `noImports` is for styles that belong to a theme.
 */
export function packCss(css: string, base: string, take: (path: string, kind: "picture" | "font") => string | null, onProblem: Found["onProblem"], noImports: boolean) {
    const found: Found = { web: [], fonts: [], onProblem, noImports }
    const whole = withoutFonts(withImports(css, base, found, [base], { left: MAX_IMPORTS }), found)
    for (const { path } of found.fonts) take(path, "font")
    const packed = whole.replace(ADDRESSES, (...args) => {
        const { skip, other, when, quoted, plain } = args.at(-1) as Record<string, string | undefined>
        if (skip !== undefined || other !== undefined || when !== undefined) return args[0]
        const address = textOf(quoted, plain)
        if (/^(data|resource):/i.test(address)) return args[0]
        const path = fileAt(address.replace(/#.*$/s, ""), "picture", found)
        const place = path ? take(path, "picture") : null
        return place === null ? "none" : written(place)
    })
    for (const { address } of found.web) if (!isFile(webFilePath(address))) onProblem(`This isn't downloaded: ${address.slice(0, 80)}`)
    return packed
}

/** `base` is the address of the style, for the ones in it that aren't whole. `fill` puts in the values of var(). */
export function readOwnCss(css: string, base: string, fill: (css: string) => string, onProblem: Found["onProblem"]) {
    const found: Found = { web: [], fonts: [], onProblem }
    const filled = withoutFonts(fill(withImports(css, base, found, [base], { left: MAX_IMPORTS })), found)
    const done = withAddresses(filled, {
        load(address) {
            if (/^(data|resource):/i.test(address)) return written(address)
            const whole = resolved(address, base, onProblem)
            // "filters.svg#glow" is one part of a drawing.
            const [file, part = ""] = whole.split(/(?=#)/)
            const path = file && fileAt(file, "picture", found)
            return path ? cssUrl(path).replace(/"\)$/, `${encodeURI(part.replace(/["\\]/g, ""))}")`) : null
        },
        onProblem,
    })
    return { css: done, web: found.web, fonts: found.fonts }
}
