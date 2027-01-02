// Files in ~/.local/state/ags-shell, by their name in there. They belong to the user, so nothing in them may get lost, also
// when somebody edits them by hand and makes a mistake: that version stays as "….broken", and the one from before is used.
import GLib from "gi://GLib"
import { createState } from "gnim"
import { Check } from "../check"
import { exists, privateDir, readText, STATE_DIR, writeText } from "../util"

/** `values` are the ones that can't be used. Without them, nothing in the file could be read. */
export type Mistake = { file: string; values?: string[]; restored?: boolean }
const [mistakes, setMistakes] = createState<Mistake[]>([])
/** What was wrong in the files, for shared/services/desktop/file-mistakes.ts */
export { mistakes }
export function addMistake(mistake: Mistake) {
    const same = mistakes.peek().find((m) => m.file === mistake.file && m.values && mistake.values)
    const others = mistakes.peek().filter((m) => m !== same)
    setMistakes([...others, same ? { ...same, values: [...same.values!, ...mistake.values!] } : mistake])
}

const isEmpty = (v: unknown) => v === null || v === "" || (typeof v === "object" && Object.keys(v!).length === 0)

/** Names of everything that a check left out, such as "shortcuts.lock". */
export function leftOut(before: unknown, after: unknown, at = ""): string[] {
    if (after === undefined) return isEmpty(before) ? [] : [at]
    if (typeof before !== "object" || before === null || typeof after !== "object" || after === null) return []
    // Entries move up when one is left out, so nobody can say which one it was.
    if (Array.isArray(before)) {
        if (Array.isArray(after) && after.length < before.length) return [at || "a list entry"]
        return before.flatMap((v, i) => leftOut(v, (after as unknown[])[i], `${at || "entry"} ${i + 1}`))
    }
    return Object.entries(before).flatMap(([key, v]) =>
        leftOut(v, Object.hasOwn(after, key) ? (after as Record<string, unknown>)[key] : undefined, at ? `${at}.${key}` : key),
    )
}

/** Undefined when it isn't JSON, or can't be saved again: lists in lists in lists, thousands of them. */
export function parseJson(text: string | null): unknown {
    try {
        const data = JSON.parse(text ?? "")
        JSON.stringify(data)
        return data
    } catch {
        return undefined
    }
}

const pathOf = (name: string) => `${STATE_DIR}/${name}`

/** The file, and the same again as the last version that works */
function write(name: string, text: string) {
    if (!writeText(pathOf(name), text)) return false
    writeText(`${pathOf(name)}.bak`, text)
    return true
}

/** Undefined when there is none, or nothing that can be used. */
export function readOwn<T>(name: string, check: Check<T>): T | undefined {
    const path = pathOf(name)
    if (!exists(path)) return undefined
    const text = readText(path)
    const data = parseJson(text)
    const value = data === undefined ? undefined : check(data)
    if (value !== undefined) {
        const values = leftOut(data, value)
        if (values.length && writeText(`${path}.broken`, text!)) {
            addMistake({ file: name, values })
            // Or the next start would say the same again.
            write(name, JSON.stringify(value, null, 2))
        } else if (text !== readText(`${path}.bak`)) writeText(`${path}.bak`, text!)
        return value
    }
    const isKept = !text || writeText(`${path}.broken`, text)
    const backup = readText(`${path}.bak`)
    const before = parseJson(backup)
    const restored = before === undefined ? undefined : check(before)
    if (text) addMistake({ file: name, restored: restored !== undefined })
    if (restored !== undefined) writeText(path, backup!)
    else if (isKept) GLib.unlink(path)
    return restored
}

export function writeOwn(name: string, data: unknown): boolean {
    privateDir(STATE_DIR)
    return write(name, JSON.stringify(data, null, 2))
}
