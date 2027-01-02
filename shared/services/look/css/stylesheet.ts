// The compiled stylesheet from styles/ and the variables that get filled into it.
import { createState } from "gnim"
import { animated, lockCurve } from "../../../settings/animations"
import { edgeOptions } from "../../../settings/bar"
import { settings } from "../../../settings/options"
import { BarEdge } from "../../../settings/types"
import { fontFamily, installedFonts } from "../fonts/fonts"

// GTK's CSS variables don't resolve reliably across layer-shell windows (and never inside
// gradients), so the stylesheet is compiled with var(--name) placeholders and the palette
// is substituted as plain hex colors whenever it changes.
export let baseCss = ""
export let defaults: Record<string, string> = {}

/** Remembers the compiled stylesheet and the default values in it. */
export function loadStylesheet(css: string) {
    // Of questions. A font of a theme can call itself sans-serif too.
    baseCss = css.replace(/font-family:\s*sans-serif/g, `font-family: "${installedFonts().usual.replace(/["\\]/g, "")}", sans-serif`)
    defaults = parseDefaults(baseCss)
}

function parseDefaults(css: string) {
    const out: Record<string, string> = {}
    const root = css.match(/:root\s*\{([^}]*)\}/)?.[1] ?? ""
    for (const [, k, v] of root.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) out[k] = v.trim()
    return out
}

const EDGES: BarEdge[] = ["top", "bottom"]
const bars = { top: edgeOptions("top"), bottom: edgeOptions("bottom") }

/** Non-color design tokens from the settings. */
export function styleVars() {
    const t = settings.theme
    const round = t.roundness.peek()
    const vars: Record<string, string> = {
        "dur": `${animated(180).peek()}ms`,
        "dur-long": `${animated(240).peek()}ms`,
        "lock-ease": `cubic-bezier(${lockCurve().join(", ")})`,
        // Below the default, pills turn into rounded rectangles.
        "r-full": round >= 1 ? "999px" : `${Math.round(20 * round)}px`,
        "panel-alpha": String(t.panelOpacity.peek()),
    }
    for (const edge of EDGES) {
        vars[`bar-alpha-${edge}`] = String(bars[edge].opacity.peek())
        const group = bars[edge].height.peek() - 2 * bars[edge].padding.peek()
        vars[`bar-height-${edge}`] = `${bars[edge].height.peek()}px`
        vars[`bar-group-${edge}`] = `${group}px`
        vars[`bar-button-${edge}`] = `${Math.min(34, group)}px`
        vars[`bar-side-${edge}`] = `${bars[edge].sidePadding.peek()}px`
    }
    for (const r of ["r-xl", "r-lg", "r-md", "r-sm", "r-xs"]) {
        vars[r] = `${Math.round(parseFloat(defaults[r]) * round)}px`
    }
    // Corners inside of other corners look right when they share their centre.
    const xs = parseFloat(vars["r-xs"])
    vars["r-workspace"] = `${xs && xs + 2}px`
    vars["r-minimap-window"] = `${Math.max(0, xs - 1)}px`
    vars["r-overview-window"] = `${Math.max(0, parseFloat(vars["r-md"]) - 4)}px`
    const font = fontFamily(t.font.peek())
    if (font) vars.font = `${font}, ${defaults.font}`
    return vars
}

export const [cssVars, setCssVars] = createState<Record<string, string>>({})

/** More than any style needs, but a long value that is used often could fill the memory. */
const MAX_FILLED = 10e6

const MAX_INSTEAD = 2000

/** Goes through every var(--name) and var(--name, something else). GTK also takes them with spaces and in capitals. */
function replaceVars(css: string, value: (name: string, instead: string | null, written: string) => string) {
    const START = /(?<![\w-])var\(\s*--([\w-]+)\s*([,)])/gi
    let out = ""
    let done = 0
    for (let found = START.exec(css); found; found = START.exec(css)) {
        let end = START.lastIndex
        if (found[2] === ",") {
            const last = Math.min(css.length, end + MAX_INSTEAD)
            let depth = 1
            for (; depth && end < last && !/[;{}]/.test(css[end]); end++) {
                if (css[end] === "(") depth++
                else if (css[end] === ")") depth--
            }
            // Its last bracket is missing.
            if (depth) continue
        }
        const instead = found[2] === "," ? css.slice(START.lastIndex, end - 1).trim() : null
        out += css.slice(done, found.index) + value(found[1], instead, css.slice(found.index, end))
        done = START.lastIndex = end
    }
    return out + css.slice(done)
}

/**
 * Fills in var(--name), also with variables that `css` defines itself. `live` says what stays for GTK to fill in, such as
 * --battery.
 */
export function fillVars(css: string, onProblem: ((text: string) => void) | null, live: (name: string) => string | null = () => null) {
    const own: Record<string, string> = {}
    for (const [, k, v] of css.matchAll(/(?<![\w-])--([\w-]+)\s*:\s*([^;}]+)/g)) own[k] = v.trim()
    const all = { ...cssVars.peek(), ...own }
    let filled = css
    // A variable can be made of others. The ones that go around in circles are never done.
    for (let pass = 0; pass < 10; pass++) {
        let size = filled.length
        const next = replaceVars(filled, (k, instead, written) => {
            if (!Object.hasOwn(all, k)) {
                const stays = live(k)
                if (stays) return stays
                if (instead !== null) return instead
                onProblem?.(`There is no variable called --${k}`)
                return written
            }
            size += all[k].length
            return size > MAX_FILLED ? "" : all[k]
        })
        if (size > MAX_FILLED) {
            onProblem?.("This style isn't used, because its variables are too long together")
            return ""
        }
        if (next === filled) break
        filled = next
    }
    const circle = [...filled.matchAll(/var\(--([\w-]+)\)/g)].find((m) => Object.hasOwn(all, m[1]))
    if (circle) onProblem?.(`You use --${circle[1]} inside of itself`)
    return filled
}
