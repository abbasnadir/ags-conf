// Reads the reference and the examples from docs/css.md.
import docs from "inline:../../../../docs/css.md"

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

export const { groups: GROUPS, examples: EXAMPLES } = parseDocs(docs)
