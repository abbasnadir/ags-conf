// The fonts that are installed. A running program only knows those from when it started, so newer ones are given to it here.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import PangoCairo from "gi://PangoCairo"
import { createState } from "gnim"
import { debounce, HOME, sh } from "../../lib/util"

export type Font = {
    name: string
    /** Has the letters A to Z, so it can write its own name */
    readable: boolean
    /** Can write the language of this PC */
    usual: boolean
    /** Some letters of a font that can't write its name */
    sample: string
}

const [fonts, setFonts] = createState<Font[]>([])
/** Sorted by name. Empty until `findFonts` was called. */
export { fonts }

const [added, setAdded] = createState(0)
/** How many were installed since the shell started */
export { added as addedFonts }

/** For font-family, "" for none. What is on the screen already only changes when this says something else than before. */
export function fontFamily(name: string) {
    const font = name.replace(/["\\;{}]/g, "").trim()
    return font && `"${font}"${added.peek() ? `, "added ${added.peek()}"` : ""}`
}

/** The same for every spelling that finds the font */
const plain = (name: string) => name.toLowerCase().replace(/\s+/g, "")
/** Not fonts, but words for the usual one */
const GENERIC = ["sans", "serif", "monospace", "systemui", "cursive", "fantasy"]

let known = new Set<string>()
export const isInstalled = (name: string) => !known.size || !name || known.has(plain(name)) || GENERIC.includes(plain(name))

const ICONS = /\b(symbols|emoji|icons?)\b/i
const tried = new Set<string>()
const LANGUAGES = GLib.get_language_names().map((l) => l.split(/[_.@]/)[0].toLowerCase())

/** The first letters in a list such as "20 5d0-5ea", or signs when there are none */
function sampleOf(charset: string) {
    let [letters, signs] = ["", ""]
    for (const range of charset.split(" ")) {
        const [from, to = from] = range.split("-").map((n) => parseInt(n, 16))
        // Accents and drawings of boxes say little about a font.
        for (let code = Math.max(from, 0x250); code <= Math.min(to, from + 8); code++) {
            const char = String.fromCodePoint(code)
            if (/\p{L}/u.test(char) && !/\p{Lm}/u.test(char)) letters += char
            else if (/[\p{S}\p{Co}]/u.test(char) && signs.length < 12) signs += char
            if ([...letters].length >= 6) return letters
        }
    }
    return letters || [...signs].slice(0, 6).join("")
}

/** Fonts for terminals have the same width for every letter. Not all of them say so. */
const widths = new Map<string, boolean>()
export function isEven({ name, readable }: Font) {
    if (!readable) return false
    if (!widths.has(name)) {
        const layout = Pango.Layout.new(PangoCairo.FontMap.get_default().create_context())
        const font = new Pango.FontDescription()
        font.set_family(name)
        font.set_size(40 * Pango.SCALE)
        layout.set_font_description(font)
        const widthOf = (text: string) => (layout.set_text(text, -1), layout.get_size()[0])
        widths.set(name, widthOf("iiii") === widthOf("MMMM"))
    }
    return widths.get(name)!
}

export async function findFonts() {
    const map = PangoCairo.FontMap.get_default()
    const names = () => map.list_families().map((f) => f.get_name())
    const loaded = new Set(names().map(plain))
    const found = new Map<string, Omit<Font, "name">>()
    const spellings = new Set<string>()
    let news = 0
    for (const line of (await sh(["fc-list", "-f", "%{file}\t%{family}\t%{lang}\t%{charset}\n"])).split("\n")) {
        const [file, families = "", languages = "", charset = ""] = line.split("\t")
        const [name, ...others] = families.split(",").filter(Boolean)
        if (!name) continue
        if (!loaded.has(plain(name)) && !tried.has(file)) {
            tried.add(file)
            try {
                map.add_font_file(file)
                news++
            } catch (e) {
                console.warn(`font ${file}:`, e)
            }
        }
        for (const n of [name, ...others]) spellings.add(plain(n))
        const all = languages.split("|").map((l) => l.split("-")[0])
        // Swahili only needs A to Z, and English also the letters of words such as "café".
        const readable = all.includes("sw") && !ICONS.test(name)
        if (found.get(name)?.readable) continue
        found.set(name, { readable, usual: readable || all.some((l) => l && LANGUAGES.includes(l)), sample: readable ? "" : sampleOf(charset) })
    }
    // Without fc-list, there are only those from the start. Kinds that GTK can't draw aren't in here.
    const usable = [...new Set(names())].filter((n) => !GENERIC.includes(plain(n)) && (!found.size || spellings.has(plain(n))))
    known = new Set([...spellings, ...usable.map(plain)])
    const list = usable.map((name) => ({ name, ...(found.get(name) ?? { readable: !ICONS.test(name), usual: !ICONS.test(name), sample: "" }) }))
    list.sort((a, b) => a.name.localeCompare(b.name))
    if (JSON.stringify(list) !== JSON.stringify(fonts.peek())) setFonts(list)
    if (news) setAdded(added.peek() + news)
}

let monitors: Gio.FileMonitor[] = []

/** Notices fonts while the shell runs. */
export function initFonts() {
    const find = debounce(1000, findFonts)
    monitors = [`${GLib.get_user_data_dir()}/fonts`, `${HOME}/.fonts`].map((folder) => {
        const monitor = Gio.File.new_for_path(folder).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null)
        monitor.connect("changed", find)
        return monitor
    })
}
