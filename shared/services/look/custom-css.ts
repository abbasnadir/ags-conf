// Custom CSS. Every style is a file in ~/.config/ags-shell/css with its own provider, which is only
// touched when that file or the theme changes.
import { Gtk, Gdk } from "ags/gtk4"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { safeCss } from "../../lib/safe-css"
import { CONFIG_DIR, debounce, ensureDir, exists, readText, writeText } from "../../lib/util"
import { settings } from "../../settings/options"
import { cssVars, fillVars } from "./stylesheet"

export const CSS_DIR = `${CONFIG_DIR}/css`

const { enabled, styles } = settings.css

const texts = new Map<string, string>()
/** Edited here, but not written yet */
const unsaved = new Set<string>()
const loaded = new Map<string, { provider: Gtk.CssProvider; css: string; priority: number }>()

const [problems, setProblems] = createState<Record<string, string[]>>({})
/** What GTK didn't understand, by file */
export { problems }

const [outsideEdit, setOutsideEdit] = createState({ file: "" })
/** Changes when a file was edited by another program */
export { outsideEdit }

export const styleName = (file: string) => file.replace(/\.css$/, "")
export const styleText = (file: string) => texts.get(file) ?? ""

const SLOW: [RegExp, string][] = [
    [/\binfinite\b/, "An endless animation redraws the shell all the time. Fine in a popup, costly in the bar."],
    [/\bblur\(/, "blur() is slow on large areas."],
    [/(^|[\s,}])\*[^{}]*\{[^}]*\btransition/, "A transition on * animates every widget at once."],
]
export const slowParts = (css: string) => SLOW.filter(([re]) => re.test(css)).map(([, text]) => text)

function load(file: string, priority: number, errors: Record<string, string[]>) {
    const list: string[] = []
    const filled = fillVars(texts.get(file) ?? "", (name) => list.push(`There is no --${name}`))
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
            list.push(`Line ${section.get_start_location().lines + 1}: ${e.message}`)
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
    const active = enabled.peek() ? styles.peek().filter((s) => s.on).map((s) => s.file) : []
    for (const [file, { provider }] of loaded) {
        if (active.includes(file)) continue
        Gtk.StyleContext.remove_provider_for_display(Gdk.Display.get_default()!, provider)
        loaded.delete(file)
    }
    const errors: Record<string, string[]> = {}
    // Above the shell's own style, in the order of the list.
    active.forEach((file, i) => load(file, Gtk.STYLE_PROVIDER_PRIORITY_USER + 1 + i, errors))
    if (JSON.stringify(errors) !== JSON.stringify(problems.peek())) setProblems(errors)
}

const save = debounce(350, () => {
    ensureDir(CSS_DIR)
    for (const file of unsaved) if (writeText(`${CSS_DIR}/${file}`, texts.get(file) ?? "")) unsaved.delete(file)
    apply()
})

export function setStyleText(file: string, text: string) {
    if (text === texts.get(file)) return
    texts.set(file, text)
    unsaved.add(file)
    save()
}

function filesOnDisk() {
    const files: string[] = []
    const en = Gio.File.new_for_path(CSS_DIR).enumerate_children("standard::name,standard::type", Gio.FileQueryInfoFlags.NONE, null)
    let info: Gio.FileInfo | null
    while ((info = en.next_file(null)) !== null) {
        if (info.get_file_type() === Gio.FileType.REGULAR && /^[^.].*\.css$/.test(info.get_name())) files.push(info.get_name())
    }
    return files.sort()
}

/** Picks up files that were added, removed or edited by another program. */
function readFiles() {
    const files = filesOnDisk()
    const known = styles.peek()
    const list = [
        ...known.filter((s) => files.includes(s.file) || unsaved.has(s.file)),
        ...files.filter((f) => !known.some((s) => s.file === f)).map((file) => ({ file, on: true })),
    ]
    let edited = ""
    for (const { file } of list) {
        if (unsaved.has(file)) continue
        const text = readText(`${CSS_DIR}/${file}`) ?? ""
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
    ensureDir(CSS_DIR)
    writeText(`${CSS_DIR}/${file}`, css)
    styles.set([...styles.peek(), { file, on: true }])
    return file
}

export function removeStyle(file: string) {
    unsaved.delete(file)
    try {
        Gio.File.new_for_path(`${CSS_DIR}/${file}`).trash(null)
    } catch {
        GLib.unlink(`${CSS_DIR}/${file}`)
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
    ensureDir(CSS_DIR)
    readFiles()
    enabled.get.subscribe(apply)
    styles.get.subscribe(apply)
    cssVars.subscribe(apply)
    monitor = Gio.File.new_for_path(CSS_DIR).monitor_directory(Gio.FileMonitorFlags.NONE, null)
    monitor.connect("changed", debounce(250, readFiles))
}
