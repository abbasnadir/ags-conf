// Finds options in the Customize window. The pages and their screens are the index themselves: every row, card and
// button on them has a label, so nothing has to be listed here again.
import { Gtk } from "ags/gtk4"
import Graphene from "gi://Graphene"
import { createRoot } from "gnim"
import { clamp, timeout } from "../../shared/lib/util"
import { goTo } from "./nav"
import { unfold } from "./rows/layout"

export type Entry = {
    title: string
    /** Page it is on, and the screen of that page */
    place: string
    /** Section it is in */
    section: string
    /** Everything else that finds it */
    words: string
    /** Where it is: a place for goTo, and the row there. Screens are gone again after reading them. */
    path: string
    widget?: Gtk.Widget
    /** The entry of a whole page or screen */
    whole?: boolean
}

/** Other words for what the pages call it */
const SYNONYMS: Record<string, string[]> = {
    colour: ["color"],
    transparent: ["opacity"],
    transparency: ["opacity"],
    translucent: ["opacity"],
    hotkey: ["shortcut"],
    keybind: ["shortcut"],
    keybinding: ["shortcut"],
    keyboard: ["shortcut", "keys"],
    monitor: ["screen"],
    display: ["screen"],
    image: ["picture", "wallpaper"],
    background: ["wallpaper"],
    corner: ["round"],
    radius: ["round"],
    gap: ["spacing", "between"],
    margin: ["spacing", "space"],
    padding: ["spacing", "space"],
    panel: ["bar", "sidebar"],
    popup: ["windows"],
    osd: ["volume display"],
    charge: ["battery"],
    launcher: ["overview"],
    taskbar: ["bar"],
    spotify: ["music"],
    song: ["music"],
    alarm: ["remind"],
    dock: ["bar"],
    browser: ["links"],
    gpu: ["graphics", "gpu"],
    shutdown: ["shut down"],
    off: ["none", "never"],
    css: ["style"],
    custom: ["css"],
    personalization: ["themes"],
    icon: ["icons"],
}

function* children(widget: Gtk.Widget) {
    for (let c = widget.get_first_child(); c; c = c.get_next_sibling()) yield c
}

const isRow = (widget: Gtk.Widget) => widget.has_css_class("settings-row")

/** Text of the first label with a class, not looking into other rows. */
function titleOf(widget: Gtk.Widget, name: string): string {
    if (widget instanceof Gtk.Label) return widget.has_css_class(name) ? widget.label : ""
    for (const c of children(widget)) {
        const title = isRow(c) ? "" : titleOf(c, name)
        if (title) return title
    }
    return ""
}

/** All text in a widget, except for rows that are found on their own. */
function wordsOf(widget: Gtk.Widget): string {
    if (widget instanceof Gtk.Label) return widget.has_css_class("icon") ? "" : widget.label
    return [...children(widget)]
        .filter((c) => c.visible && !(isRow(c) && titleOf(c, "settings-title")))
        .map(wordsOf)
        .join(" ")
}

/** A page itself */
export const pageEntry = (path: string, title: string): Entry => ({ title, place: "", section: "", words: "", path, whole: true })

/** Sections and rows of a page or a screen. */
export function entriesOf(where: Pick<Entry, "path" | "place">, root: Gtk.Widget): Entry[] {
    const found: Entry[] = []
    const walk = (widget: Gtk.Widget, section: string) => {
        if (!widget.visible) return
        const isSection = widget.has_css_class("settings-section")
        if (isSection || isRow(widget)) {
            const title = titleOf(widget, isSection ? "settings-section-title" : "settings-title")
            if (title) found.push({ ...where, title, section: isSection ? "" : section, words: wordsOf(widget), widget })
            // What is folded into a row belongs to it.
            if (title) section = isSection || !section ? title : `${section} › ${title}`
        }
        for (const c of children(widget)) walk(c, section)
    }
    walk(root, "")
    return found
}

/** Builds a screen, reads it and throws it away. */
export function screenEntries(path: string, page: string, make: () => JSX.Element): Entry[] {
    return createRoot((dispose) => {
        const root = make() as Gtk.Widget
        const title = titleOf(root, "settings-heading")
        const found = entriesOf({ path, place: `${page} › ${title}` }, root).map(({ widget: _, ...entry }) => entry)
        dispose()
        return [{ title, place: page, section: "", words: "", path, whole: true }, ...found]
    })
}

/** How well a word fits, 0 = not at all. */
function score({ title, place, section, words }: Entry, word: string): number {
    const at = title.toLowerCase().indexOf(word)
    if (at === 0) return 5
    if (at > 0) return title[at - 1] === " " ? 4 : 2
    if (section.toLowerCase().includes(word) || place.toLowerCase().includes(word)) return 1.5
    return words.toLowerCase().includes(word) ? 1 : 0
}

export function search(entries: Entry[], query: string): Entry[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    // A row that only leads to a screen would be there twice.
    const screens = new Set(entries.filter((e) => e.whole).map((e) => `${e.place}/${e.title}`))
    return entries
        .filter((e) => e.whole || !screens.has(`${e.place}/${e.title}`))
        .map((entry) => {
            const scores = words.map((w) => Math.max(score(entry, w), ...(SYNONYMS[w] ?? []).map((s) => score(entry, s) * 0.9)))
            return { entry, total: scores.includes(0) ? 0 : scores.reduce((a, b) => a + b, 0) }
        })
        .filter((r) => r.total > 0)
        .sort((a, b) => b.total - a.total || Number(b.entry.whole ?? false) - Number(a.entry.whole ?? false))
        .slice(0, 24)
        .map((r) => r.entry)
}

/** Opens the page and points at the row. `root` is the page that is open then. */
export function openEntry(entry: Entry, root: () => Gtk.Widget) {
    goTo(entry.path)
    if (entry.whole) return
    const same = (e: Entry) => e.title === entry.title && e.section === entry.section
    const widget = entry.widget ?? entriesOf(entry, root()).find(same)?.widget
    if (!widget) return
    unfold(widget)
    // Once everything has folded out
    timeout(260, () => {
        const scroll = widget.get_ancestor(Gtk.ScrolledWindow.$gtype) as Gtk.ScrolledWindow | null
        const content = (scroll?.get_child() as Gtk.Viewport | null)?.get_child()
        if (!scroll || !content) return
        const [ok, point] = widget.compute_point(content, new Graphene.Point())
        const { vadjustment: v } = scroll
        if (ok) v.value = clamp(point.y - 80, 0, Math.max(0, v.upper - v.pageSize))
        widget.add_css_class("found")
        timeout(1800, () => widget.remove_css_class("found"))
    })
}
