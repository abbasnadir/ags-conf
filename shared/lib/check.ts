// Strict checks for data from files that any program can write to, such as settings.json.
// A check returns the value when it can be used, and undefined when it can't.
import { parseHex } from "./color"
import { parseKeys } from "./keys"

export type Check<T> = (value: unknown) => T | undefined

export const flag: Check<boolean> = (v) => (typeof v === "boolean" ? v : undefined)

export const number: Check<number> = (v) => (typeof v === "number" && Number.isFinite(v) ? v : undefined)

/** A number outside of it becomes the nearest one inside. */
export const between =
    (min: number, max: number): Check<number> =>
    (v) =>
        number(v) === undefined ? undefined : Math.min(max, Math.max(min, v as number))

/** Whole ones, 0 = never. Programs that wait don't understand parts of a second. */
export const minutes: Check<number> = (v) => {
    const value = between(0, 1440)(v)
    return value && Math.max(1, Math.round(value))
}

export const matching =
    (pattern: RegExp): Check<string> =>
    (v) =>
        typeof v === "string" && pattern.test(v) ? v : undefined

/** Can have several lines */
export const text = matching(/^(?:[^\p{Cc}]|[\t\n\r]){0,20000}$/u)
export const line = matching(/^[^\p{Cc}]{0,1000}$/u)
/** Every object in JavaScript has something called "constructor", so looking that up in a list would find it. */
const isBuiltIn = (name: string) => name in Object.prototype
/** Names that the shell gives to things */
export const id: Check<string> = (v) => (typeof v === "string" && /^\w[\w.-]{0,99}$/.test(v) && !isBuiltIn(v) ? v : undefined)
/** A file or folder, "" = none. Programs take a name like "--quit" for an option. */
export const path: Check<string> = (v) => (v === "" || /^[/~]/.test(line(v) ?? "") ? (v as string) : undefined)
/** A day that exists. Not before 2000, because repeating tasks count from there. */
export const date: Check<string> = (v) => {
    if (typeof v !== "string" || !/^2\d{3}-\d\d-\d\d$/.test(v)) return undefined
    const day = new Date(`${v}T00:00:00Z`)
    // The 31st of a shorter month would become the 1st of the next one.
    return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(v) ? v : undefined
}
/** How a date is written. The width of a part, as in "%99999d", could make it endless. */
export const dateFormat: Check<string> = (v) => line(v)?.slice(0, 200).replace(/%[-_0^#+\d]*/g, (start) => start.replace(/\d+/g, (n) => (n.startsWith("0") ? "0" : "")))
/** A few lines, or they would push away what is below */
export const note: Check<string> = (v) => text(v)?.split("\n").slice(0, 10).join("\n").slice(0, 1000)
export const time = matching(/^([01]\d|2[0-3]):[0-5]\d$/)
/** "" = the usual one */
export const color: Check<string> = (v) => (v === "" || (typeof v === "string" && parseHex(v)) ? v : undefined)
export const webAddress = matching(/^https?:\/\/[^\s\p{Cc}]{1,2000}$/iu)
/** A shortcut, "" = none */
export const keys: Check<string> = (v) => (v === "" ? v : typeof v === "string" ? (parseKeys(v) ?? undefined) : undefined)

export const oneOf =
    <T extends string>(...values: T[]): Check<T> =>
    (v) =>
        values.find((x) => x === v)

export const either =
    <A, B>(a: Check<A>, b: Check<B>): Check<A | B> =>
    (v) =>
        a(v) ?? b(v)

/** Leaves out what can't be used */
export const listOf =
    <T>(check: Check<T>, max = 5000): Check<T[]> =>
    (v) =>
        Array.isArray(v) ? v.slice(0, max).flatMap((x) => check(x) ?? []) : undefined

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

function entries(v: Record<string, unknown>, check: (key: string, value: unknown) => unknown, max = 5000) {
    return Object.fromEntries(Object.entries(v).slice(0, max).flatMap(([k, x]) => {
        const value = isBuiltIn(k) ? undefined : check(k, x)
        return value === undefined ? [] : [[k, value]]
    }))
}

/** The most entries that something with a widget or a shortcut for each of them can have. More would stop the shell for minutes. */
export const MANY = 500

/** Any names, all with the same kind of value. Leaves out what can't be used. */
export const mapOf =
    <T>(name: Check<string>, check: Check<T>, max = 5000): Check<Record<string, T>> =>
    (v) =>
        isObject(v) ? (entries(v, (k, x) => (name(k) === undefined ? undefined : check(x)), max) as Record<string, T>) : undefined

/** These names and no others. Leaves out what can't be used, or everything when that is one of `needed`. */
export const shape =
    <T extends object>(checks: { [K in keyof T]-?: Check<NonNullable<T[K]>> }, needed: (keyof T)[] = []): Check<T> =>
    (v) => {
        if (!isObject(v)) return undefined
        const all = checks as Record<string, Check<unknown>>
        const result = entries(v, (k, x) => (Object.hasOwn(all, k) ? all[k](x) : undefined)) as T
        return needed.every((k) => k in result) ? result : undefined
    }

/** Same kind of value as this one */
export function like<T>(example: T): Check<T> {
    const checks: Record<string, Check<unknown>> = { string: text, number, boolean: flag }
    const check = checks[typeof example]
    if (!check) throw new Error("only text, numbers and switches have a check of their own")
    return check as Check<T>
}
