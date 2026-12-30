// Reads the reference and the examples from docs/css.md, and what is missing there from the stylesheet.
import docs from "inline:../../../../docs/css.md"
import { baseCss } from "../../../../shared/services/look/stylesheet"

type Group = { title: string; text: string; entries: { code: string; text: string }[] }

function parseDocs(md: string) {
    const groups: Group[] = []
    const examples: { title: string; css: string }[] = []
    let code: string[] | null = null
    for (const line of md.split("\n")) {
        const group = groups[groups.length - 1]
        if (line.startsWith("```")) {
            if (code && examples.length) examples[examples.length - 1].css = code.join("\n") + "\n"
            code = code ? null : []
        } else if (code) code.push(line)
        else if (line.startsWith("### ")) examples.push({ title: line.slice(4), css: "" })
        else if (line.startsWith("## ")) groups.push({ title: line.slice(3), text: "", entries: [] })
        else if (group) {
            const row = line.match(/^\| `(.+?)` \| (.+) \|$/)
            if (row) group.entries.push({ code: row[1], text: row[2] })
            else if (line && !line.startsWith("|")) group.text += `${line} `
        }
    }
    return { groups: groups.filter((g) => g.entries.length), examples }
}

const { groups, examples } = parseDocs(docs)
export const EXAMPLES = examples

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

/** Everything that can be styled. */
export function reference(): Group[] {
    const entries = undescribed().map((code) => ({ code, text: "" }))
    if (!entries.length) return groups
    return [...groups, { title: "Other parts", text: "From the stylesheet of the shell, without a description.", entries }]
}
