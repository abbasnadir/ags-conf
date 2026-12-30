// Widgets that a style brings along, as "@widget name { ... }". They are only boxes and texts for the style to draw on:
// nothing in them can be clicked or run, so shared styles may have them too. All of it is explained in docs/css.md.
import { linesOf, STRING } from "./safe-css"

export type WidgetPlace = "desktop" | "lock-screen"
export type Side = "left" | "right" | "top" | "bottom"

/** `text` is null for a box. `cover` is a box with the picture of the album. */
export type WidgetPart = { name: string; text: string | null; cover: boolean; sides: Side[]; fill: boolean }

export type StyleWidget = {
    name: string
    on: WidgetPlace[]
    /** "clock" is the place of the clock on the lock screen */
    at: Side[] | "clock"
    width: number
    height: number
    /** Name of the only screen that has it, "" for all of them */
    screen: string
    parts: WidgetPart[]
}

const PLACES: WidgetPlace[] = ["desktop", "lock-screen"]
const SIDES: Side[] = ["left", "right", "top", "bottom"]
const MAX_WIDGETS = 20
const MAX_PARTS = 60
const MAX_TEXT = 200
const SIZE = { least: 10, most: 2000 }

const COMMENTS = /\/\*[^]*?(?:\*\/|$)/g
const WIDGETS = new RegExp(`\\/\\*[^]*?(?:\\*\\/|$)|(?<name>@widget\\b[^{};"']*)(?:\\{(?<body>(?:"[^"\\n]*"|'[^'\\n]*'|[^"'{}])*)\\})?|${STRING}`, "gi")
const WORDS = /"[^"\n]*"|'[^'\n]*'|\[[\w-]*\]|[^\s"'[\]]+/g
/** Between quotes nothing counts */
const splitAt = (text: string, sign: "," | ";") => text.match(new RegExp(`(?:"[^"\\n]*"|'[^'\\n]*'|[^"'${sign}])+`, "g")) ?? []

const isSide = (word: string): word is Side => SIDES.includes(word as Side)

function part(text: string, tell: (text: string) => void): WidgetPart | null {
    const [name = "", ...words] = text.match(WORDS) ?? []
    if (!/^[a-z][\w-]*$/i.test(name)) return tell(`“${name.slice(0, 40)}” can't be the name of a part`), null
    const made: WidgetPart = { name, text: null, cover: false, sides: [], fill: false }
    for (const word of words) {
        if (/^["']/.test(word)) made.text = word.slice(1, -1).slice(0, MAX_TEXT)
        else if (word === "[cover]") made.cover = true
        else if (word === "fill") made.fill = true
        else if (isSide(word)) made.sides.push(word)
        else if (word !== "center") tell(`The part “${name}” can't have “${word.slice(0, 40)}”`)
    }
    return made
}

function widget(name: string, body: string, tell: (text: string) => void): StyleWidget | null {
    if (!/^[a-z][\w-]*$/i.test(name)) return tell("Write a name after @widget, such as @widget my-clock { }"), null
    const made: StyleWidget = { name, on: ["desktop"], at: [], width: 240, height: 240, screen: "", parts: [] }
    for (const line of splitAt(body, ";")) {
        const at = line.indexOf(":")
        const key = line.slice(0, Math.max(0, at)).trim().toLowerCase()
        const value = line.slice(at + 1).trim()
        if (!line.trim()) continue
        const words = value.split(/[\s,]+/).filter(Boolean)
        if (key === "on") {
            const wrong = words.find((w) => !PLACES.includes(w as WidgetPlace))
            if (wrong) tell(`“${wrong.slice(0, 40)}” isn't a place. Use desktop or lock-screen`)
            made.on = PLACES.filter((p) => words.includes(p))
        } else if (key === "at") {
            const wrong = words.find((w) => !isSide(w) && w !== "center" && w !== "clock")
            if (wrong) tell(`“${wrong.slice(0, 40)}” isn't a place. Use top, bottom, left, right, center or clock`)
            made.at = words.includes("clock") ? "clock" : words.filter(isSide)
        } else if (key === "size") {
            const [width, height = width] = words.map(parseFloat)
            const fits = (n: number) => n >= SIZE.least && n <= SIZE.most
            if (fits(width) && fits(height)) Object.assign(made, { width: Math.round(width), height: Math.round(height) })
            else tell(`The size has to be from ${SIZE.least}px to ${SIZE.most}px`)
        } else if (key === "screen") made.screen = value.slice(0, 100)
        else if (key === "parts") {
            const all = splitAt(value, ",")
            if (all.length > MAX_PARTS) tell(`A widget can only have ${MAX_PARTS} parts`)
            made.parts = all.slice(0, MAX_PARTS).flatMap((p) => part(p, tell) ?? [])
        } else tell(`A widget can't have “${(key || line.trim()).slice(0, 40)}”`)
    }
    if (!made.parts.length) tell("This widget has no parts, so you can't see it")
    return made
}

/** Takes the widgets out of a style, because GTK doesn't know them. */
export function readWidgets(css: string, onProblem: (text: string) => void): { css: string; widgets: StyleWidget[] } {
    const widgets: StyleWidget[] = []
    if (!/@widget/i.test(css)) return { css, widgets }
    const rest = css.replace(WIDGETS, (...args) => {
        const { name, body } = args.at(-1) as Record<string, string | undefined>
        if (name === undefined) return args[0]
        if (body === undefined) {
            onProblem("Your @widget needs a { and a } around its lines")
            return ` ${linesOf(args[0])}`
        }
        const title = name.slice("@widget".length).replace(COMMENTS, " ").trim().replace(/^#/, "")
        const made = widget(title, body.replace(COMMENTS, " "), (text) => onProblem(title ? `@widget ${title.slice(0, 40)}: ${text}` : text))
        if (made && widgets.push(made) > MAX_WIDGETS) {
            widgets.pop()
            onProblem(`A style can only have ${MAX_WIDGETS} widgets`)
        }
        return ` ${linesOf(args[0])}`
    })
    return { css: rest, widgets }
}
