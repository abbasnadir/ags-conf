// Custom CSS. Every style is a file with its own provider, which is only touched when that file or the theme changes.
// They are in ~/.config/ags-shell/css, where you can also edit them yourself.
import { Gtk, Gdk } from "ags/gtk4"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { asking } from "../../lib/questions"
import { safeCss } from "../../lib/safe-css"
import { linkAnswers, readShared, sharedFiles, sharedPath, writeShared } from "../../lib/shared-folder"
import { CACHE_DIR, CONFIG_DIR, debounce, ensureDir, exists, readText, writeText } from "../../lib/util"
import { settings } from "../../settings/options"
import { notify } from "../desktop/notifications"
import { cssVars, fillVars } from "./stylesheet"

export const CSS_DIR = `${CONFIG_DIR}/css`

const { enabled, styles } = settings.css

const texts = new Map<string, string>()
/** Edited here, but not written yet */
const unsaved = new Set<string>()
const loaded = new Map<string, { provider: Gtk.CssProvider; css: string; priority: number }>()

/** GTK warns about this after the last line of a rule, but CSS doesn't need it there and the line works. */
const NO_PROBLEM = "Expected ';' at end of block"

const [problems, setProblems] = createState<Record<string, string[]>>({})
/** What GTK didn't understand, by file */
export { problems }

const [outsideEdit, setOutsideEdit] = createState({ file: "" })
/** Changes when a file was edited by another program */
export { outsideEdit }

export const styleName = (file: string) => file.replace(/\.css$/, "")
export const styleText = (file: string) => texts.get(file) ?? ""

const movesEverything = (css: string) =>
    css.split("}").some((rule) => {
        const [selector, body = ""] = rule.split("{")
        return /(^|[\s,])\*/.test(selector) && /\btransition/.test(body)
    })
const SLOW: [(css: string) => boolean, string][] = [
    [(css) => /\binfinite\b/.test(css), "An endless animation redraws the shell all the time. Fine in a popup, costly in the bar."],
    [(css) => /\bblur\(/.test(css), "blur() is slow on large areas."],
    [movesEverything, "A transition on * animates every widget at once."],
]
export const slowParts = (css: string) => SLOW.filter(([isIn]) => isIn(css)).map(([, text]) => text)

/** Exists for some seconds after a style was loaded, and longer only when the shell didn't survive that. */
const TRYING = `${CACHE_DIR}/trying-css`
/** How many times in a row it didn't. Once can also be a PC that was switched off. */
let failed = Number(readText(TRYING)) || 0
const survived = debounce(10_000, () => {
    failed = 0
    GLib.unlink(TRYING)
})

function trying() {
    ensureDir(CACHE_DIR)
    writeText(TRYING, String(failed + 1))
    survived()
}

function load(file: string, priority: number, errors: Record<string, string[]>) {
    const list: string[] = []
    const filled = fillVars(texts.get(file) ?? "", (problem) => list.push(problem))
    const css = safeCss(filled, (problem) => list.push(problem))
    const display = Gdk.Display.get_default()!
    let entry = loaded.get(file)
    if (entry?.css === css && entry.priority === priority) {
        if (problems.peek()[file]) errors[file] = problems.peek()[file]
        return
    }
    const provider = entry?.provider ?? new Gtk.CssProvider()
    if (entry?.css !== css) {
        const id = provider.connect("parsing-error", (_, section, e) => {
            if (e.message !== NO_PROBLEM) list.push(`Line ${section.get_start_location().lines + 1}: ${e.message}`)
        })
        provider.load_from_string(css)
        provider.disconnect(id)
    } else if (problems.peek()[file]) {
        list.push(...problems.peek()[file])
    }
    if (list.length) errors[file] = [...new Set(list)]
    if (entry?.priority !== priority) {
        if (entry) Gtk.StyleContext.remove_provider_for_display(display, provider)
        Gtk.StyleContext.add_provider_for_display(display, provider, priority)
    }
    loaded.set(file, { provider, css, priority })
}

function apply() {
    const active = enabled.peek() && !asking.peek() ? styles.peek().filter((s) => s.on).map((s) => s.file) : []
    for (const [file, { provider }] of loaded) {
        if (active.includes(file)) continue
        Gtk.StyleContext.remove_provider_for_display(Gdk.Display.get_default()!, provider)
        loaded.delete(file)
    }
    if (active.length) trying()
    const errors: Record<string, string[]> = {}
    // Above the shell's own style, in the order of the list.
    active.forEach((file, i) => load(file, Gtk.STYLE_PROVIDER_PRIORITY_USER + 1 + i, errors))
    if (JSON.stringify(errors) !== JSON.stringify(problems.peek())) setProblems(errors)
}

const save = debounce(350, () => {
    for (const file of unsaved) if (writeShared(`css/${file}`, texts.get(file) ?? "")) unsaved.delete(file)
    apply()
})

export function setStyleText(file: string, text: string) {
    if (text === texts.get(file)) return
    texts.set(file, text)
    unsaved.add(file)
    save()
}

/** Picks up files that were added, removed or edited by another program. */
function readFiles() {
    // The link has to be allowed first.
    if (sharedPath("css") === null) return
    const files = (sharedFiles("css") ?? []).filter((name) => /^[^.].*\.css$/.test(name))
    const known = styles.peek()
    const list = [
        ...known.filter((s) => files.includes(s.file) || unsaved.has(s.file)),
        ...files.filter((f) => !known.some((s) => s.file === f)).map((file) => ({ file, on: true })),
    ]
    let edited = ""
    for (const { file } of list) {
        if (unsaved.has(file)) continue
        const text = readShared(`css/${file}`) ?? ""
        if (text === texts.get(file)?.trim()) continue
        texts.set(file, text)
        edited = file
    }
    if (JSON.stringify(list) !== JSON.stringify(known)) styles.set(list)
    if (edited) setOutsideEdit({ file: edited })
    apply()
}

/** Returns the name of the new file. */
export function addStyle(name: string, css = "") {
    const base = name.trim().replace(/[/\\]/g, "-").replace(/^\.+/, "") || "Style"
    let file = `${base}.css`
    for (let i = 2; exists(`${CSS_DIR}/${file}`); i++) file = `${base} ${i}.css`
    texts.set(file, css)
    writeShared(`css/${file}`, css)
    styles.set([...styles.peek(), { file, on: true }])
    return file
}

export function removeStyle(file: string) {
    unsaved.delete(file)
    const path = sharedPath(`css/${file}`)
    try {
        if (path) Gio.File.new_for_path(path).trash(null)
    } catch {
        GLib.unlink(path!)
    }
    texts.delete(file)
    styles.set(styles.peek().filter((s) => s.file !== file))
}

export function moveStyle(file: string, by: -1 | 1) {
    const list = [...styles.peek()]
    const i = list.findIndex((s) => s.file === file)
    if (i < 0 || !list[i + by]) return
    ;[list[i], list[i + by]] = [list[i + by], list[i]]
    styles.set(list)
}

export function setStyleOn(file: string, on: boolean) {
    styles.set(styles.peek().map((s) => (s.file === file ? { ...s, on } : s)))
}

let monitor: Gio.FileMonitor | null = null

export function initCss() {
    if (failed >= 2) {
        failed = 0
        GLib.unlink(TRYING)
        if (enabled.peek()) {
            enabled.set(false)
            notify("Custom CSS is off", "The shell stopped twice right after loading your styles. Turn them on again in Customize > Custom CSS.")
        }
    }
    readFiles()
    if (sharedPath("css")) ensureDir(CSS_DIR)
    enabled.get.subscribe(apply)
    styles.get.subscribe(apply)
    cssVars.subscribe(apply)
    asking.subscribe(apply)
    linkAnswers.subscribe(readFiles)
    monitor = Gio.File.new_for_path(CSS_DIR).monitor_directory(Gio.FileMonitorFlags.NONE, null)
    monitor.connect("changed", debounce(250, readFiles))
}
