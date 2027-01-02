// Math in the search.
import { copyToClipboard } from "../../shared/lib/clipboard"
import { runTool } from "../../shared/lib/tools"
import { Result } from "./result"

const ARITH = /^[\s\d.,+\-*/^%()!]+$/
const UNITS = /^\s*[-+]?\d[\d.,]*\s*[a-zµ°$€£%]+.*\s(to|in|->)\s+\S+/i
const FUNCS = /^\s*(sqrt|cbrt|sin|cos|tan|asin|acos|atan|log|ln|exp|abs|factorial)\s*\(/i

/** These functions of qalc read and write files or run something, and text can be pasted from anywhere. */
const FILES = /export|load|save|plot|command/i

export function looksLikeMath(text: string) {
    const t = text.trim()
    if (!t || !/\d/.test(t)) return FUNCS.test(t)
    if (ARITH.test(t)) return /\d\s*[+\-*/^%!]|[)(]/.test(t)
    return UNITS.test(t) || FUNCS.test(t)
}

export async function calcResults(expr: string): Promise<Result[]> {
    const e = expr.trim()
    if (!e || FILES.test(e)) return []
    const out = (await runTool("calculator", { expr: e })).trim().split("\n").pop()?.trim() ?? ""
    if (!out || out === e || /^error/i.test(out)) return []
    return [
        {
            glyph: "calculate",
            title: out,
            subtitle: `${e}  ·  Enter to copy`,
            action: "Copy",
            activate: () => copyToClipboard(out),
        },
    ]
}
