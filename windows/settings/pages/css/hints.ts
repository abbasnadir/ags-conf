// What GTK says nothing about, although it's slow or does something else than it looks like. They are only hints: a style
// can mean it.
import { Gtk } from "ags/gtk4"
import { readWidgets } from "../../../../shared/lib/css-widgets"
import { baseCss } from "../../../../shared/services/look/stylesheet"
import { reference } from "./docs"

const STRINGS = /"(?:\\[^]|[^"\\\n])*"?|'(?:\\[^]|[^'\\\n])*'?/g
const HTML = /^(div|span|p|a|img|input|body|html|ul|ol|li|h[1-6]|table|tr|td|section|header|footer|nav|main)$/
/** What the widget of a style can have by itself */
const WIDGET_CLASSES = "style-widget desktop lock-screen has-battery charging has-song playing".split(" ")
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
        ...WIDGET_CLASSES,
        ...classesIn(baseCss),
        ...reference().flatMap((g) => g.entries.flatMap((e) => classesIn(`${e.code} ${e.text}`))),
    ])
    return known
}

const keyframesIn = (css: string) => [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1])
const isKeyword = (value: string) => /^(none|inherit|initial|unset|0)?$/i.test(value)

/** What else can be in an animation: times, curves and how it plays */
const NOT_NAMES = /^([\d.+-].*|.*[(),].*|infinite|linear|ease(-in)?(-out)?|step-(start|end)|normal|(alternate-)?reverse|alternate|forwards|backwards|both|running|paused)$/i

function missingAnimations(style: Style) {
    const names = new Set([...keyframesIn(style.text), ...keyframesIn(baseCss)])
    return valuesOf(style, /^animation(-name)?$/)
        .flatMap((v) => v.split(/,(?![^(]*\))/))
        .filter((v) => !isKeyword(v.trim()) && !/""|\bvar\(/.test(v) && !v.split(/\s+/).some((word) => names.has(word)))
        .map((v) => v.trim().split(/\s+/).find((word) => !NOT_NAMES.test(word)) ?? v.trim())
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
        "Your animation never ends, so it uses power for as long as you can see it. Avoid this in the bar, because the bar is always visible.",
    (s) => /\bblur\(/.test(s.text) && "blur() can slow down your PC. Only use it on small parts.",
    (s) =>
        s.rules.some((r) => /(^|[\s,])\*/.test(r.selector) && /\btransition/.test(r.body)) &&
        "Your transition on * animates everything at once and can slow down the shell. Use it on single names instead.",
    (s) =>
        selectorsOf(s).some((all) => all.split(",").some((one) => /(^|\s):(hover|active|focus|focus-within|disabled|checked)$/i.test(one.trim()))) &&
        "Your state has no name in front of it, so it changes everything. Write them together, such as .clock:hover.",
    (s, css) => {
        const own = readWidgets(css, () => {}).widgets.flatMap((w) => w.parts.map((p) => p.name))
        const names = selectorsOf(s).flatMap(classesIn).filter((c) => !knownClasses().has(c) && !own.includes(c))
        return names.length > 0 && `Check these names for typos, because they aren't in the list above: ${list(names.map((n) => `.${n}`))}`
    },
    (s) => {
        const names = selectorsOf(s).flatMap((all) => all.split(/[\s,>+~]+/)).map((one) => one.match(/^[a-z][\w-]*/i)?.[0] ?? "")
        const wrong = names.filter((n) => HTML.test(n) || /[A-Z]/.test(n))
        return wrong.length > 0 && `GTK doesn't know these names: ${list(wrong)}. Use names such as box, button and label, in small letters.`
    },
    (s) => {
        const missing = missingAnimations(s)
        return missing.length > 0 && `Add @keyframes for these animations, or they won't play: ${list(missing)}`
    },
    (s) => {
        const missing = missingColors(s)
        return missing.length > 0 && `Check these colors for typos, because they don't exist: ${list(missing.map((n) => `@${n}`))}`
    },
    (s) =>
        valuesOf(s, /^border(-(top|bottom|left|right))?$/).some((v) => !isKeyword(v) && !/\b(none|hidden|solid|dashed|dotted|double|groove|ridge|inset|outset|var)\b/.test(v)) &&
        "You won't see your border without a kind of line. Write it like this: 1px solid red.",
    (_, css) => {
        const bare = css.replace(STRINGS, "")
        return bare.lastIndexOf("/*") > bare.lastIndexOf("*/") && "You didn't close a comment, so the rest of your style is ignored. Write */ where the comment ends."
    },
    (s) => /(^|[\s;{}])\/\//.test(s.text) && "You can't write comments with // in CSS. Write /* like this */.",
    (s) => /[“”‘’]/.test(s.text) && "You can't use “curly quotes” in CSS. Write \"straight ones\".",
]

export const hintsFor = (css: string) => {
    const style = read(css)
    return HINTS.map((hint) => hint(style, css)).filter((text): text is string => !!text)
}
