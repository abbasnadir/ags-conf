// Writes into every function of a copy of the shell that it ran, and lists all functions in functions.json.
// node instrument.mjs <copy> <folder of typescript>
import { createRequire } from "node:module"
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join, relative } from "node:path"

const [root, from] = process.argv.slice(2)
const ts = createRequire(join(from, "x.js"))("typescript")
const SKIP = new Set(["node_modules", "@girs", ".git", "tests", "docs", "assets"])

function* files(folder) {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
        if (SKIP.has(entry.name)) continue
        const path = join(folder, entry.name)
        if (entry.isDirectory()) yield* files(path)
        else if (/\.tsx?$/.test(path) && !path.endsWith(".d.ts")) yield path
    }
}

/** The name that people would call it by, or "" for a small one that is only handed to another function */
function nameOf(node) {
    if (node.name) return node.name.getText()
    let parent = node.parent
    while (ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent)) parent = parent.parent
    // const save = debounce(300, () => ...)
    if (ts.isCallExpression(parent) && ts.isVariableDeclaration(parent.parent)) parent = parent.parent
    if ((ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent)) && parent.name) return parent.name.getText()
    return ""
}

const functions = []
for (const path of files(root)) {
    const text = readFileSync(path, "utf8")
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const inserts = []
    const visit = (node, outer) => {
        let inner = outer
        if (ts.isFunctionLike(node) && node.body) {
            const id = functions.length
            const name = nameOf(node)
            inner = name ? (outer ? `${outer}.${name}` : name) : outer
            functions.push({ file: relative(root, path), line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, name: name && inner })
            const mark = `(globalThis.__ran??=new Set()).add(${id})`
            if (ts.isBlock(node.body)) inserts.push([node.body.getStart() + 1, ` ${mark};`])
            else inserts.push([node.body.getStart(), `(${mark},(`], [node.body.getEnd(), "))"])
        }
        ts.forEachChild(node, (child) => visit(child, inner))
    }
    visit(source, "")
    // Of two at the same place, the outer one has to stay outside.
    const sorted = inserts.map((insert, i) => [...insert, i]).sort((a, b) => b[0] - a[0] || (a[1].startsWith("))") ? a[2] - b[2] : b[2] - a[2]))
    let result = text
    for (const [at, added] of sorted) result = result.slice(0, at) + added + result.slice(at)
    writeFileSync(path, result)
}
writeFileSync(join(root, "functions.json"), JSON.stringify(functions))
const named = functions.filter((f) => f.name)
console.log(`${functions.length} functions, ${named.length} of them with a name`)
