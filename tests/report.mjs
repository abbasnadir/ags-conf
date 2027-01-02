// Says which tests failed, which errors the shell wrote, and which functions and cases never ran.
// node report.mjs <functions.json> <folder with the results>
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const [list, out] = process.argv.slice(2)
const read = (name) => (existsSync(join(out, name)) ? readFileSync(join(out, name), "utf8") : "")

const areas = readdirSync(out, { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => f.name)
const unfinished = areas.filter((area) => !read(`${area}/results.txt`).trimEnd().endsWith("\nend"))
const results = areas.map((area) => read(`${area}/results.txt`).replace(/^end\n/m, "")).join("")
const count = (kind) => results.split("\n").filter((l) => l.startsWith(kind)).length

/** From the libraries, not from the shell: an empty workspace has no active window, the fake power profiles are of an older kind, and the clicks of tests have no event. */
const KNOWN = [/json_(object|node)_get|astal_hyprland_hyprland_get_client|gdk_event_get_modifier_state/]

const errors = new Map()
for (const area of areas) {
    let expected = []
    let during = `${area}: start`
    const log = read(`${area}/shell.log`).split("\n")
    log.forEach((line, i) => {
        if (line.includes(">>> ")) [during, expected] = [line.split(">>> ")[1], []]
        if (line.includes(">>? ")) expected.push(line.split(">>? ")[1])
        if (!/JS ERROR|Unhandled promise|CRITICAL/.test(line)) return
        const all = log.slice(i, i + 4).join("\n")
        if (KNOWN.some((k) => k.test(all)) || expected.some((text) => all.includes(text))) return
        // Without the time and the name of the program, which are never the same
        const text = [line.replace(/^.*?(\w+-CRITICAL|JS ERROR|Unhandled)/, "$1").replace(/\d\d:\d\d:\d\d\.\d+: /, ""), ...log.slice(i + 1, i + 4)].join("\n    ").replace(/\/\w+-ags\.js/g, "/ags.js")
        const known = errors.get(text)
        if (known) known.times++
        else errors.set(text, { during, times: 1 })
    })
}

const all = JSON.parse(readFileSync(list, "utf8"))
const ran = new Set(areas.flatMap((area) => ["ran", "ran-login"].flatMap((name) => JSON.parse(read(`${area}/${name}.json`) || "[]"))))
const marks = all.map((f, id) => ({ ...f, ran: ran.has(id) }))
const functions = marks.filter((f) => !f.when)
const named = functions.filter((f) => f.name)
const missed = named.filter((f) => !f.ran)
writeFileSync(join(out, "not-run.txt"), functions.filter((f) => !f.ran).map((f) => `${f.file}:${f.line} ${f.name || `(inside of ${f.in || "the file"})`}`).join("\n") + "\n")

// The functions with the most cases that no test has come first.
const cases = marks.filter((f) => f.when)
const untested = new Map()
for (const c of cases.filter((c) => !c.ran)) {
    const place = `${c.file} ${c.in || "(at the start)"}`
    untested.set(place, [...(untested.get(place) ?? []), `    line ${c.line}, never ${c.is ? "true" : "false"}: ${c.when}`])
}
const sorted = [...untested].sort((a, b) => b[1].length - a[1].length)
writeFileSync(join(out, "not-tested.txt"), sorted.map(([place, lines]) => `${place}: ${lines.length}\n${lines.join("\n")}`).join("\n\n") + "\n")

for (const line of results.split("\n").reduce((all, l) => (/^(ok  |FAIL|\.\.\.\.|end)/.test(l) ? [...all, l] : [...all.slice(0, -1), `${all.at(-1)}\n${l}`]), []))
    if (/^(FAIL|\.\.\.\.)/.test(line)) console.log(line.trimEnd())
for (const [text, { during, times }] of errors) console.log(`ERROR during "${during}"${times > 1 ? ` (${times} times)` : ""}\n    ${text}`)
for (const area of unfinished) console.log(`The shell stopped before the last test of “${area}”, see ${join(out, area)}`)
console.log(
    `\n${count("ok  ")} tests passed, ${count("FAIL")} failed, ${errors.size} errors in the log\n` +
        `${named.length - missed.length} of ${named.length} named functions ran, and ${functions.filter((f) => f.ran).length} of all ${functions.length}. The others: ${join(out, "not-run.txt")}\n` +
        `${cases.filter((c) => c.ran).length} of ${cases.length} cases in them were tested. The others: ${join(out, "not-tested.txt")}`,
)
process.exit(count("FAIL") || errors.size || unfinished.length ? 1 : 0)
