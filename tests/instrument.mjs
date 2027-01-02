// Writes into every function of a copy of the shell that it ran, and into each of its cases that it was taken: what happens when an
// "if" is true and when not, and after an error. All of them are listed in functions.json.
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

const all = []
for (const path of files(root)) {
    const text = readFileSync(path, "utf8")
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const note = (node, entry) => {
        all.push({ file: relative(root, path), line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, ...entry })
        return `(globalThis.__ran??=new Set()).add(${all.length - 1})`
    }
    const short = (node) => node.getText().replace(/\s+/g, " ").slice(0, 70)
    const block = (mark, code) => `{ ${mark};${code}\n}`
    const value = (mark, code) => `(${mark},(${code}))`

    /** The code of a node, with the marks in everything inside of it. `outer` = the function around it */
    const write = (node, outer) => {
        let inner = outer
        const own = new Map()
        if (ts.isFunctionLike(node) && node.body) {
            const name = nameOf(node)
            inner = name ? (outer ? `${outer}.${name}` : name) : outer
            const mark = note(node, { name: name && inner, in: outer })
            own.set(node.body, (code) => (ts.isBlock(node.body) ? `{ ${mark};${code.slice(1)}` : value(mark, code)))
        } else if (ts.isIfStatement(node)) {
            const about = { in: outer, when: short(node.expression) }
            const [yes, no] = [note(node, { ...about, is: true }), note(node, { ...about, is: false })]
            own.set(node.thenStatement, (code) => block(yes, code) + (node.elseStatement ? "" : ` else ${no};`))
            if (node.elseStatement) own.set(node.elseStatement, (code) => block(no, code))
        } else if (ts.isConditionalExpression(node)) {
            const about = { in: outer, when: short(node.condition) }
            const [yes, no] = [note(node, { ...about, is: true }), note(node, { ...about, is: false })]
            own.set(node.whenTrue, (code) => value(yes, code)).set(node.whenFalse, (code) => value(no, code))
        } else if (ts.isCatchClause(node)) {
            const mark = note(node, { in: outer, when: "there is an error", is: true })
            own.set(node.block, (code) => `{ ${mark};${code.slice(1)}`)
        }
        let result = ""
        let at = node.getStart()
        ts.forEachChild(node, (child) => {
            // Comments and spaces before it stay as they are.
            const start = child.getStart()
            if (child.getEnd() === start) return
            const code = write(child, inner)
            result += text.slice(at, start) + (own.get(child)?.(code) ?? code)
            at = child.getEnd()
        })
        return result + text.slice(at, node.getEnd())
    }
    const start = source.getStart()
    writeFileSync(path, text.slice(0, start) + write(source, "") + text.slice(source.getEnd()))
}
writeFileSync(join(root, "functions.json"), JSON.stringify(all))
const functions = all.filter((f) => !f.when)
console.log(`${functions.length} functions, ${functions.filter((f) => f.name).length} of them with a name, and ${all.length - functions.length} cases in them`)
