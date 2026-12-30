// The fonts that are installed. A running program only knows those from when it started, so newer ones are given to it here.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import PangoCairo from "gi://PangoCairo"
import { createState } from "gnim"
import { debounce, HOME, sh } from "../../lib/util"

/** `readable` ones can write their own name */
export type Font = { name: string; readable: boolean }

const [fonts, setFonts] = createState<Font[]>([])
/** Sorted by name, first those with the letters A to Z. Empty until `findFonts` was called. */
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

export async function findFonts() {
    const map = PangoCairo.FontMap.get_default()
    const names = () => map.list_families().map((f) => f.get_name())
    const loaded = new Set(names().map(plain))
    const found = new Map<string, boolean>()
    const all = new Set<string>()
    let news = 0
    for (const line of (await sh(["fc-list", "-f", "%{file}\t%{family}\t%{lang}\n"])).split("\n")) {
        const [file, families = "", languages = ""] = line.split("\t")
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
        for (const n of [name, ...others]) all.add(plain(n))
        // Swahili only needs A to Z, and English also the letters of words such as "café".
        found.set(name, found.get(name) || (languages.split("|").includes("sw") && !ICONS.test(name)))
    }
    // Without fc-list, there are only those from the start. Kinds that GTK can't draw aren't in here.
    const usable = [...new Set(names())].filter((n) => !GENERIC.includes(plain(n)) && (!found.size || all.has(plain(n))))
    known = new Set([...all, ...usable.map(plain)])
    const list = usable.map((name) => ({ name, readable: found.get(name) ?? !ICONS.test(name) }))
    list.sort((a, b) => Number(b.readable) - Number(a.readable) || a.name.localeCompare(b.name))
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
