// What a part of the shell is called in CSS, and which rules give it its look. GTK doesn't tell where a value comes from, so
// the rules are compared with the widget here.
import { Gtk } from "ags/gtk4"
import { stylesInUse } from "../../../../shared/services/look/css/custom-css"
import { optionsCss, shellCss } from "../../../../shared/services/look/theme"
import { OTHER_VALUES, reference } from "./docs"

type Compound = { type: string; id: string; classes: string[]; not: Compound[]; places: string[]; states: string[] }
type Step = { part: Compound; join: string }
type Selector = { text: string; steps: Step[]; weight: number; states: string }

const PLACE = /^:(root|(first|last|only)-child|nth-(last-)?child\()/

function compound(text: string): Compound {
    const part: Compound = { type: "", id: "", classes: [], not: [], places: [], states: [] }
    for (const [token] of text.matchAll(/[#.]?[\w-]+|\*|::?[\w-]+(\([^)]*\))?/g)) {
        if (token.startsWith("#")) part.id = token.slice(1)
        else if (token.startsWith(".")) part.classes.push(token.slice(1))
        else if (token.startsWith(":not(")) part.not.push(compound(token.slice(5, -1)))
        else if (PLACE.test(token)) part.places.push(token)
        else if (token.startsWith(":")) part.states.push(token)
        else if (token !== "*") part.type = token
    }
    return part
}

const weightOf = (c: Compound): number =>
    (c.id ? 10000 : 0) + 100 * (c.classes.length + c.places.length + c.states.length) + (c.type ? 1 : 0) + c.not.reduce((n, p) => n + weightOf(p), 0)

function selector(text: string): Selector {
    const words = text
        .trim()
        .replace(/\([^)]*\)/g, (inside) => inside.replace(/\s+/g, ""))
        .replace(/\s*([>~]|\+(?![^(]*\)))\s*/g, " $1 ")
        .split(/\s+/)
    const steps: Step[] = []
    let join = " "
    for (const word of words) {
        if (/^[>+~]$/.test(word)) join = word
        else {
            steps.push({ part: compound(word), join })
            join = " "
        }
    }
    return {
        text: text.trim().replace(/\s+/g, " "),
        steps,
        weight: steps.reduce((n, s) => n + weightOf(s.part), 0),
        states: [...new Set(steps.flatMap((s) => s.part.states))].join(""),
    }
}

/** Widgets without a name of their own have the one of their kind. */
const idOf = (w: Gtk.Widget) => (/^(Gtk|Gjs|Astal|Adw|Webkit)/i.test(w.name) ? "" : w.name)

function shownChildren(parent: Gtk.Widget | null) {
    const children: Gtk.Widget[] = []
    for (let c = parent?.get_first_child() ?? null; c; c = c.get_next_sibling()) if (c.visible) children.push(c)
    return children
}

function isAt(w: Gtk.Widget, place: string) {
    if (place === ":root") return !w.get_parent()
    const all = shownChildren(w.get_parent())
    const at = all.indexOf(w) + 1
    const last = all.length - at + 1
    if (place === ":first-child") return at === 1
    if (place === ":last-child") return last === 1
    if (place === ":only-child") return all.length === 1
    const [, back, inside] = place.match(/^:nth-(last-)?child\((.*)\)$/) ?? []
    const rule = { odd: "2n+1", even: "2n" }[inside] ?? inside ?? ""
    const [, step, plus] = rule.match(/^(?:([+-]?\d*)n)?([+-]?\d+)?$/) ?? []
    const every = step === undefined ? 0 : step === "" || step === "+" ? 1 : step === "-" ? -1 : Number(step)
    const rest = (back ? last : at) - Number(plus ?? 0)
    return every === 0 ? rest === 0 : rest % every === 0 && rest / every >= 0
}

const isPart = (w: Gtk.Widget, c: Compound): boolean =>
    (!c.type || c.type === w.get_css_name()) &&
    (!c.id || c.id === w.name) &&
    c.classes.every((name) => w.has_css_class(name)) &&
    // States come and go, so those that must not be there are left out.
    !c.not.some((n) => !n.states.length && isPart(w, n)) &&
    c.places.every((p) => isAt(w, p))

function isMatch(w: Gtk.Widget, steps: Step[], at = steps.length - 1): boolean {
    if (!isPart(w, steps[at].part)) return false
    if (at === 0) return true
    const { join } = steps[at]
    if (join === "+" || join === "~") {
        const all = shownChildren(w.get_parent())
        const before = all.slice(0, all.indexOf(w)).reverse()
        return (join === "+" ? before.slice(0, 1) : before).some((s) => isMatch(s, steps, at - 1))
    }
    for (let p = w.get_parent(); p; p = p.get_parent()) {
        if (isMatch(p, steps, at - 1)) return true
        if (join === ">") return false
    }
    return false
}

// ---------------------------------------------------------------- names

export type Name = { code: string; text: string }

/** These tables aren't about parts of the shell. */
const NOT_PARTS = ["States", "Colors", "Sizes and font", "Properties", "Live values", OTHER_VALUES]
const EVERYWHERE = "Used everywhere"

let entries: { code: string; text: string; everywhere: boolean; selector: Selector }[] | null = null
function parts() {
    entries ??= reference()
        .filter((g) => !NOT_PARTS.includes(g.title))
        .flatMap((g) => g.entries.map((e) => ({ ...e, everywhere: g.title === EVERYWHERE, selector: selector(e.code) })))
        .filter((e) => e.code !== "*" && !e.selector.states)
        .sort((a, b) => b.selector.weight - a.selector.weight)
    return entries
}

function namesOf(w: Gtk.Widget) {
    const found = parts().filter((e) => isMatch(w, e.selector.steps))
    const id = idOf(w)
    if (id && !found.some((e) => e.code === `#${id}`)) found.unshift({ code: `#${id}`, text: "Only this one", everywhere: false, selector: selector(`#${id}`) })
    return found
}

/** The part at a place, which can be around the widget there, and its names from the inside to the outside. */
export function partAt(widget: Gtk.Widget): { widget: Gtk.Widget; names: Name[] } | null {
    let part: Gtk.Widget | null = null
    const names: (Name & { everywhere: boolean; widget: Gtk.Widget })[] = []
    for (let w: Gtk.Widget | null = widget; w; w = w.get_parent()) {
        const found = namesOf(w)
        if (found.length) part ??= w
        for (const { code, text, everywhere } of found) if (!names.some((n) => n.code === code)) names.push({ code, text, everywhere, widget: w })
    }
    if (!part) return null
    // ".icon" alone is every icon there is.
    const first = names[0]
    const around = first.everywhere ? names.find((n) => !n.everywhere) : undefined
    if (around && (around.widget !== first.widget || first.code.startsWith("."))) {
        const code = `${around.code}${around.widget === first.widget ? "" : " "}${first.code}`
        names.unshift({ ...first, code, text: `${first.text.split(". ")[0]}, only here` })
    }
    return { widget: part, names: names.slice(0, 9).map(({ code, text }) => ({ code, text })) }
}

// ---------------------------------------------------------------- rules

type Rule = { selectors: Selector[]; body: [string, string][] }
/** `from` is the selector of the rule, `states` when it counts, such as ":hover", and `style` is one of the custom styles. */
export type Value = { name: string; value: string; from: string; states: string; style: string; inherited: boolean }

function rulesIn(css: string): Rule[] {
    const parts = css.replace(/\/\*[^]*?(\*\/|$)/g, " ").split(/([{}])/)
    const open: string[] = []
    const rules: Rule[] = []
    parts.forEach((part, i) => {
        if (part === "}") open.pop()
        if (part !== "{") return
        const head = parts[i - 1].slice(parts[i - 1].lastIndexOf(";") + 1).trim()
        // Steps of animations, and rules that only count for some screens
        const isInside = open.some((h) => h.startsWith("@"))
        open.push(head)
        if (isInside || !head || head.startsWith("@")) return
        const body = [...parts[i + 1].matchAll(/(?:[^;"']|"[^"]*"|'[^']*')+/g)].flatMap(([line]): [string, string][] => {
            const at = line.indexOf(":")
            const name = line.slice(0, at).trim()
            return at > 0 && !name.startsWith("--") ? [[name, line.slice(at + 1).trim().replace(/\s+/g, " ")]] : []
        })
        if (body.length) rules.push({ selectors: head.split(/,(?![^(]*\))/).filter((s) => s.trim()).map(selector), body })
    })
    return rules
}

/** Rules of each stylesheet by its place, which are only read again when it changes */
const read = new Map<number, { css: string; rules: Rule[] }>()
function rulesOf(place: number, css: string) {
    const known = read.get(place)
    if (known?.css === css) return known.rules
    const rules = rulesIn(css)
    read.set(place, { css, rules })
    return rules
}

/** The ones that win last */
const sheets = () => {
    const styles = stylesInUse()
    const isTheme = (s: { name: string }) => s.name.startsWith("theme/")
    return [{ name: "", css: shellCss() }, ...styles.filter(isTheme), { name: "", css: optionsCss() }, ...styles.filter((s) => !isTheme(s))]
}

/** The values that win, for each state */
function valuesOf(w: Gtk.Widget) {
    const won = new Map<string, Value>()
    for (const [place, { name: style, css }] of sheets().entries()) {
        const hits = rulesOf(place, css).flatMap(({ selectors, body }) => {
            const best = selectors.filter((s) => isMatch(w, s.steps)).sort((a, b) => b.weight - a.weight)
            // Each state is a case of its own.
            return best.filter((s, i) => best.findIndex((b) => b.states === s.states) === i).map((s) => ({ s, body }))
        })
        hits.sort((a, b) => a.s.weight - b.s.weight)
        for (const { s, body } of hits) {
            for (const [name, value] of body) won.set(`${s.states} ${name}`, { name, value, from: s.text, states: s.states, style, inherited: false })
        }
    }
    return [...won.values()]
}

const INHERITED = ["color", "font-family", "font-size", "font-weight"]
const isInherited = (value: string) => /^(inherit|unset)$/.test(value)

/** `values` is what gives a part its look. `off` are the ones that only take away what GTK would do by itself. */
export function look(w: Gtk.Widget): { values: Value[]; off: Value[] } {
    const own = valuesOf(w)
    const missing = INHERITED.filter((name) => !own.some((v) => v.name === name && !v.states && !isInherited(v.value)))
    const around: Value[] = []
    for (let p = w.get_parent(); p && missing.length; p = p.get_parent()) {
        for (const v of valuesOf(p)) {
            const at = v.states || isInherited(v.value) ? -1 : missing.indexOf(v.name)
            if (at < 0) continue
            missing.splice(at, 1)
            around.push({ ...v, inherited: true })
        }
    }
    const isOff = (v: Value) => !v.states && !v.style && /^(none|0|0px|inherit|unset|normal)$/.test(v.value)
    // Rules for everything say the least about this part.
    const order = (v: Value) => (v.style ? 0 : v.states ? 3 : v.inherited ? 4 : v.from === "*" ? 5 : 1)
    const values = [...own.filter((v) => !isOff(v)), ...around].sort((a, b) => order(a) - order(b))
    return { values, off: own.filter(isOff) }
}

/** The values of each rule together, like they are written in CSS */
export function byRule(values: Value[]) {
    const rules: { from: string; style: string; inherited: boolean; values: Value[] }[] = []
    for (const v of values) {
        const same = rules.find((r) => r.from === v.from && r.style === v.style && r.inherited === v.inherited)
        if (same) same.values.push(v)
        else rules.push({ from: v.from, style: v.style, inherited: v.inherited, values: [v] })
    }
    return rules
}
