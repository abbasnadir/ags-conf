// What the tests in areas/ are made of. Everything runs inside of the real shell, in the fake PC.
import app from "ags/gtk4/app"
import { Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { hypr } from "../shared/lib/hyprland"
import { registry } from "../shared/services/popups"
import { readText, sh, writeText } from "../shared/lib/util"

interface Test {
    area: string
    name: string
    run: () => unknown
    seconds: number
}
const tests: Test[] = []
let current = ""

/**
 * Starts a list of tests. It has the name of its file, which is also what `tests/run.sh <name>` looks for. The last one is like mayLog(), for
 * errors that come before the first test.
 */
export function area(name: string, add: () => void, mayLogAtStart: string[] = []) {
    current = name
    if (GLib.getenv("TEST_AREA") === name) mayLog(...mayLogAtStart)
    add()
}

export function test(name: string, run: () => unknown, seconds = 60) {
    tests.push({ area: current, name, run, seconds })
}

// ---------------------------------------------------------------- checks

const shown = (value: unknown) => {
    const text = typeof value === "string" ? JSON.stringify(value) : (JSON.stringify(value) ?? String(value))
    return text.length > 300 ? `${text.slice(0, 300)}…` : text
}

/** The same as JSON, no matter in which order keys are */
const sorted = (value: unknown): unknown =>
    Array.isArray(value)
        ? value.map(sorted)
        : value && typeof value === "object"
          ? Object.fromEntries(
                Object.entries(value)
                    .filter(([, v]) => v !== undefined)
                    .sort(([a], [b]) => (a < b ? -1 : 1))
                    .map(([k, v]) => [k, sorted(v)]),
            )
          : value

export function equal(got: unknown, expected: unknown, what = "") {
    if (JSON.stringify(sorted(got)) !== JSON.stringify(sorted(expected)))
        throw new Error(`${what && `${what}: `}got ${shown(got)}, expected ${shown(expected)}`)
}

export function ok(value: unknown, what = "should be true") {
    if (!value) throw new Error(what)
}

export function has(text: unknown, part: string | RegExp) {
    const found = typeof part === "string" ? String(text).includes(part) : part.test(String(text))
    if (!found) throw new Error(`${shown(text)} doesn't have ${part}`)
}

export async function fails(run: () => unknown, message?: string | RegExp) {
    try {
        await run()
    } catch (e) {
        if (message) has(e, message)
        return
    }
    throw new Error("should have failed")
}

export const sleep = (ms: number) =>
    new Promise<void>((done) => void GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => (done(), GLib.SOURCE_REMOVE)))

/** Waits until something is true. */
export async function until<T>(get: () => T, what: string | (() => string) = "it never happened", ms = 5000): Promise<NonNullable<T>> {
    for (let waited = 0; waited < ms; waited += 50) {
        const value = get()
        if (value) return value
        await sleep(50)
    }
    throw new Error(typeof what === "string" ? what : what())
}

/** For a test of what goes wrong: errors in the log with this text belong to it. All others count as a failure. */
export const mayLog = (...texts: string[]) => texts.forEach((text) => console.log(`>>? ${text}`))

// ---------------------------------------------------------------- the fake PC

/** What programs were called with since the last `forgetCalls` */
export const calls = () => (readText("/tmp/calls.log") ?? "").split("\n").filter(Boolean)
export const forgetCalls = () => writeText("/tmp/calls.log", "")
export const called = (part: string | RegExp, ms?: number) =>
    until(() => calls().find((c) => (typeof part === "string" ? c.includes(part) : part.test(c))), () => `${part} wasn't called, only ${shown(calls())}`, ms)

const callMock = (service: string, path: string, method: string, args: GLib.Variant) =>
    new Promise<void>((done, failed) =>
        Gio.DBus.system.call(service, path, "org.freedesktop.DBus.Mock", method, args, null, Gio.DBusCallFlags.NONE, -1, null, (bus, res) => {
            try {
                bus!.call_finish(res)
                done()
            } catch (e) {
                failed(e)
            }
        }),
    )

/** Changes what a fake device says, such as the charge of the battery */
export const setDevice = (service: string, path: string, about: string, values: Record<string, GLib.Variant>) =>
    callMock(service, path, "UpdateProperties", new GLib.Variant("(sa{sv})", [about, values]))

/** Gives a method of a fake device another answer, as Python code */
export const changeDevice = (service: string, path: string, about: string, method: string, code: string) =>
    callMock(service, path, "AddMethod", new GLib.Variant("(sssss)", [about, method, "", "", code]))

/** Lets a fake service tell something, such as that the PC goes to sleep */
export const signal = (service: string, path: string, about: string, name: string, kind: string, args: GLib.Variant[]) =>
    callMock(service, path, "EmitSignal", new GLib.Variant("(sssav)", [about, name, kind, args]))

/** Hyprland answers some questions with something else, such as `{ "j/cursorpos": { x: 1, y: 2 } }`. `told` is everything that the shell wants from it. */
export async function withHyprland(answers: Record<string, unknown>, run: (told: string[]) => unknown) {
    const real = { ask: hypr.message_async, answer: hypr.message_finish }
    const told: string[] = []
    Object.assign(hypr, {
        message_async(message: string, done: (h: unknown, answer: unknown) => void) {
            told.push(message)
            const fake = answers[message]
            if (fake !== undefined) done(hypr, { fake: typeof fake === "string" ? fake : JSON.stringify(fake) })
            else if (message.startsWith("eval")) done(hypr, { fake: "ok" })
            else real.ask.call(hypr, message, done as never)
        },
        message_finish: (answer: { fake?: string }) => answer.fake ?? real.answer.call(hypr, answer as never),
    })
    try {
        await run(told)
    } finally {
        Object.assign(hypr, { message_async: real.ask, message_finish: real.answer })
    }
}

/** A font with a name that isn't installed */
export async function makeFont(path: string, letter: string) {
    const [file, family] = (await sh(["fc-match", "-f", "%{file}\t%{family[0]}", "Adwaita Sans:lang=en"])).split("\t")
    const bytes = GLib.file_get_contents(file)[1]
    const name = letter.repeat(family.length)
    let data = ""
    for (let i = 0; i < bytes.length; i += 8192) data += String.fromCharCode(...bytes.subarray(i, i + 8192))
    const wide = (s: string) => [...s].map((c) => `\0${c}`).join("")
    data = data.split(wide(family)).join(wide(name)).split(family).join(name)
    GLib.file_set_contents(path, Uint8Array.from(data, (c) => c.charCodeAt(0)))
    return name
}

// ---------------------------------------------------------------- what is on the screen

export function* widgets(root: Gtk.Widget): Generator<Gtk.Widget> {
    yield root
    for (let child = root.get_first_child(); child; child = child.get_next_sibling()) yield* widgets(child)
}

export const all = <T extends Gtk.Widget>(root: Gtk.Widget, type: abstract new (...args: any[]) => T, only: (w: T) => unknown = () => true) =>
    [...widgets(root)].filter((w): w is T => w instanceof type && !!only(w as T))

export const windowOf = (name: string) => registry.get(name)!.win

/** All text that can be seen in it */
export const textsIn = (root: Gtk.Widget) => all(root, Gtk.Label, (l) => l.get_mapped()).map((l) => l.label)

/** The button with this text or tooltip */
export function button(root: Gtk.Widget, text: string) {
    const found = all(root, Gtk.Button, (b) => b.get_mapped()).find(
        (b) => b.tooltipText === text || all(b, Gtk.Label).some((l) => l.label === text),
    )
    if (!found) throw new Error(`there is no button "${text}", only ${shown(textsIn(root))}`)
    return found
}

export const press = (root: Gtk.Widget, text: string) => button(root, text).emit("clicked")

// ---------------------------------------------------------------- running them

const write = (name: string, text: string) => writeText(`/out/${name}`, text)

/** Saves which functions ran. Called often, so that a crash doesn't lose it. */
function saveRan() {
    write("ran.json", JSON.stringify([...((globalThis as any).__ran ?? [])]))
}

export function start() {
    // A test may keep the shell from ending.
    const quit = app.quit.bind(app)
    const only = GLib.getenv("TEST_AREA")
    const lines: string[] = []
    const say = (line: string) => {
        lines.push(line)
        write("results.txt", lines.join("\n") + "\n")
    }
    const runAll = async () => {
        await until(() => registry.size > 5, "the shell didn't start", 20000)
        await sleep(3000)
        saveRan()
        for (const { area, name, run, seconds } of tests) {
            if (only && area !== only) continue
            // So that an error in the log can be matched with its test
            console.log(`>>> ${area}: ${name}`)
            say(`.... ${area}: ${name}`)
            let result = "ok  "
            let why = ""
            try {
                const late = sleep(seconds * 1000).then(() => Promise.reject(new Error(`took more than ${seconds} seconds`)))
                await Promise.race([run(), late])
                late.catch(() => {})
            } catch (e) {
                result = "FAIL"
                why = `\n         ${e}\n${String((e as Error)?.stack ?? "").split("\n").slice(0, 4).map((l) => `         ${l}`).join("\n")}`
            }
            lines.pop()
            say(`${result} ${area}: ${name}${why}`)
            saveRan()
        }
        say("end")
        quit()
    }
    runAll().catch((e) => (say(`FAIL the tests themselves: ${e}`), quit()))
}
