// Reads the reference from docs/css.md, and what is missing there from the stylesheet.
import docs from "inline:../../../../docs/css.md"
import { baseCss, cssVars } from "../../../../shared/services/look/css/stylesheet"

type Group = { title: string; text: string; entries: { code: string; text: string }[] }

function parseDocs(md: string) {
    const groups: Group[] = []
    let isCode = false
    for (const line of md.split("\n")) {
        const group = groups[groups.length - 1]
        if (line.startsWith("```")) isCode = !isCode
        else if (isCode) continue
        else if (line.startsWith("## ")) groups.push({ title: line.slice(3), text: "", entries: [] })
        else if (group) {
            const row = line.match(/^\| `(.+?)` \| (.+) \|$/)
            if (row) group.entries.push({ code: row[1], text: row[2] })
            // What comes after the table is for reading in the file.
            else if (line && !line.startsWith("|") && !group.entries.length) group.text += `${line} `
        }
    }
    return groups.filter((g) => g.entries.length)
}

const groups = parseDocs(docs)
export const OTHER_VALUES = "Other values"

/** The login screen and safety questions, which custom CSS doesn't reach. */
const FIXED = /^(lock-|question$|other-site|ai-web-ask$|web-question)/

const classesIn = (selector: string) => [...selector.matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1])

/** Selectors of the stylesheet with a class that docs/css.md doesn't have, the shortest one for each. */
function undescribed() {
    const known = new Set(
        groups.flatMap((g) =>
            g.entries.flatMap((e) => [e.code, ...[...e.text.matchAll(/`([^`]+)`/g)].map((m) => m[1])].flatMap(classesIn)),
        ),
    )
    const found = new Map<string, string>()
    for (const [, selectors] of baseCss.replace(/\/\*[^]*?\*\//g, "").matchAll(/([^{};]+)\{/g)) {
        for (const selector of selectors.split(",").map((s) => s.trim().replace(/\s+/g, " "))) {
            const classes = classesIn(selector)
            if (classes.some((c) => FIXED.test(c))) continue
            for (const c of classes) {
                if (!known.has(c) && selector.length < (found.get(c)?.length ?? Infinity)) found.set(c, selector)
            }
        }
    }
    return [...new Set(found.values())].sort()
}

/** Values that the shell fills in, and docs/css.md doesn't have */
function undescribedValues() {
    const known: string[] = docs.match(/--[\w-]+/g) ?? []
    return Object.keys(cssVars.peek()).map((name) => name.replace(/_/g, "-")).filter((name) => !known.includes(`--${name}`)).sort()
}

/** Everything that can be styled. */
export function reference(): Group[] {
    const values = undescribedValues().map((name) => ({ code: `var(--${name})`, text: "" }))
    const all = values.length ? [...groups, { title: OTHER_VALUES, text: "", entries: values }] : groups
    const entries = undescribed().map((code) => ({ code, text: "" }))
    if (!entries.length) return all
    return [...all, { title: "Other parts", text: "You can change these too, but they have no description.", entries }]
}
