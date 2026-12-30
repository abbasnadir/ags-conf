// What GTK says nothing about, although it's slow or does something else than it looks like. They are only hints: a style
// can mean it.
import { Gtk } from "ags/gtk4"
import { baseCss } from "../../../../shared/services/look/stylesheet"
import { reference } from "./docs"

const STRINGS = /"(?:\\[^]|[^"\\\n])*"?|'(?:\\[^]|[^'\\\n])*'?/g
const HTML = /^(div|span|p|a|img|input|body|html|ul|ol|li|h[1-6]|table|tr|td|section|header|footer|nav|main)$/
/** Of GTK itself, or only on a widget at times */
const GTK_CLASSES = "horizontal vertical flat linked background csd solid-csd fullscreen maximized tiled dark light rtl ltr top bottom left right start end undershoot overshoot sourceview".split(" ")

type Rule = { selector: string; body: string }
type Style = { text: string; rules: Rule[] }

function read(css: string): Style {
    const text = css.replace(/\/\*[^]*?(\*\/|$)/g, " ").replace(STRINGS, '""')
    const parts = text.split(/([{}])/)
    const rules = parts.flatMap((part, i) =>
        part === "{" ? [{ selector: parts[i - 1].slice(parts[i - 1].lastIndexOf(";") + 1).trim(), body: parts[i + 1] }] : [],
    )
    return { text, rules }
}

const list = (names: Iterable<string>) => [...new Set(names)].slice(0, 5).join(", ")
const valuesOf = ({ rules }: Style, name: RegExp) =>
    rules.flatMap((r) => r.body.split(";").map((d) => d.match(/^\s*([\w-]+)\s*:([^]*)$/))).flatMap((d) => (d && name.test(d[1]) ? [d[2].trim()] : []))
const selectorsOf = ({ rules }: Style) => rules.map((r) => r.selector).filter((s) => !s.startsWith("@") && !/^(from|to|[\d.]+%)/.test(s))

let known: Set<string> | null = null
const classesIn = (text: string) => [...text.matchAll(/\.([a-z_][\w-]*)/gi)].map((m) => m[1])
function knownClasses() {
    known ??= new Set([
        ...GTK_CLASSES,
        ...classesIn(baseCss),
        ...reference().flatMap((g) => g.entries.flatMap((e) => classesIn(`${e.code} ${e.text}`))),
    ])
    return known
}

const keyframesIn = (css: string) => [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1])
const isKeyword = (value: string) => /^(none|inherit|initial|unset|0)?$/i.test(value)

function missingAnimations(style: Style) {
    const names = new Set([...keyframesIn(style.text), ...keyframesIn(baseCss)])
    return valuesOf(style, /^animation(-name)?$/)
        .flatMap((v) => v.split(/,(?![^(]*\))/))
        .filter((v) => !isKeyword(v.trim()) && !/""|\bvar\(/.test(v) && !v.split(/\s+/).some((word) => names.has(word)))
        .map((v) => v.trim())
}

function missingColors(style: Style) {
    const own = new Set([...style.text.matchAll(/@define-color\s+([\w-]+)/g)].map((m) => m[1]))
    const context = new Gtk.Label().get_style_context()
    return style.rules.flatMap((r) => [...r.body.matchAll(/@([\w-]+)/g)].map((m) => m[1])).filter((name) => !own.has(name) && !context.lookup_color(name)[0])
}

/** What each one says, or "" */
const HINTS: ((style: Style, css: string) => string | false)[] = [
    (s) =>
        valuesOf(s, /^animation(-iteration-count)?$/).some((v) => /\binfinite\b|(?<![\w.-])\d{4,}(?![\w.])/.test(v)) &&
        "An endless animation redraws the shell for as long as you can see it. Fine in a popup, costly in the bar.",
    (s) => /\bblur\(/.test(s.text) && "blur() is slow on large areas.",
    (s) =>
        s.rules.some((r) => /(^|[\s,])\*/.test(r.selector) && /\btransition/.test(r.body)) &&
        "A transition on * animates every widget at once.",
    (s) =>
        selectorsOf(s).some((all) => all.split(",").some((one) => /(^|\s):(hover|active|focus|focus-within|disabled|checked)$/i.test(one.trim()))) &&
        "A state such as :hover without a name right before it is for everything there. Write .clock:hover, without a space.",
    (s) => {
        const names = selectorsOf(s).flatMap(classesIn).filter((c) => !knownClasses().has(c))
        return names.length > 0 && `Not in the list above, so maybe a typo: ${list(names.map((n) => `.${n}`))}`
    },
    (s) => {
        const names = selectorsOf(s).flatMap((all) => all.split(/[\s,>+~]+/)).map((one) => one.match(/^[a-z][\w-]*/i)?.[0] ?? "")
        const wrong = names.filter((n) => HTML.test(n) || /[A-Z]/.test(n))
        return wrong.length > 0 && `GTK has other names than web pages, all in small letters, such as box, button and label: ${list(wrong)}`
    },
    (s) => {
        const missing = missingAnimations(s)
        return missing.length > 0 && `There are no @keyframes with that name: ${list(missing)}`
    },
    (s) => {
        const missing = missingColors(s)
        return missing.length > 0 && `There is no color called ${list(missing.map((n) => `@${n}`))}`
    },
    (s) =>
        valuesOf(s, /^border(-(top|bottom|left|right))?$/).some((v) => !isKeyword(v) && !/\b(none|hidden|solid|dashed|dotted|double|groove|ridge|inset|outset|var)\b/.test(v)) &&
        "A border needs a kind of line, or it isn't drawn: 1px solid red.",
    (_, css) => {
        const bare = css.replace(STRINGS, "")
        return bare.lastIndexOf("/*") > bare.lastIndexOf("*/") && "A /* is never closed, so everything after it is left out."
    },
    (s) => /(^|[\s;{}])\/\//.test(s.text) && "// isn't a comment in CSS and breaks what comes after it. Write /* like this */.",
    (s) => /[“”‘’]/.test(s.text) && "“ and ” aren't quotes in CSS. Write \"straight ones\".",
]

export const hintsFor = (css: string) => {
    const style = read(css)
    return HINTS.map((hint) => hint(style, css)).filter((text): text is string => !!text)
}
