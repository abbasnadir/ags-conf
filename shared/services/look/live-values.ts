// Values that change by themselves, such as var(--battery), for custom CSS. Only those that a style uses are read. GTK fills
// them in, from a tiny style on every window, so the styles themselves don't have to be loaded again each time.
import app from "ags/gtk4/app"
import { Gtk } from "ags/gtk4"
import AstalMpris from "gi://AstalMpris"
import GLib from "gi://GLib"
import { Accessor, createComputed, createExternal } from "gnim"
import { oneLine } from "../../lib/outside-text"
import { readText } from "../../lib/util"
import { shortTime } from "../../settings/clock"
import { activePlayer } from "../desktop/media"
import { speakerMuted, speakerVolume } from "../devices/audio"
import { batteryPercent } from "../devices/battery"
import { brightness } from "../devices/brightness"
import { cpuTemperature } from "../devices/sensors"

const every = <T>(seconds: number, read: () => T) =>
    createExternal<T>(read(), (set) => {
        const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => (set(read()), GLib.SOURCE_CONTINUE))
        set(read())
        return () => GLib.source_remove(id)
    })

export const now = every(1, () => GLib.DateTime.new_now_local())

/** Seconds since four in the morning. Hands go on from there without ever turning back, except at that time. */
const NIGHT = 4 * 3600
const DAY = 24 * 3600
const daySeconds = createComputed(() => {
    const t = now()
    return (t.get_hour() * 3600 + t.get_minute() * 60 + t.get_second() - NIGHT + DAY) % DAY
})

let last = { idle: 0, all: 0 }
function readCpu() {
    const times = (readText("/proc/stat") ?? "").split("\n")[0].trim().split(/\s+/).slice(1, 9).map(Number)
    const all = times.reduce((a, b) => a + b, 0)
    const idle = (times[3] ?? 0) + (times[4] ?? 0)
    const share = all > last.all ? 1 - (idle - last.idle) / (all - last.all) : 0
    last = { idle, all }
    return share * 100
}
function readMemory() {
    const text = readText("/proc/meminfo") ?? ""
    const kb = (name: string) => Number(text.match(new RegExp(`^${name}:\\s+(\\d+)`, "m"))?.[1] ?? 0)
    return kb("MemTotal") ? (1 - kb("MemAvailable") / kb("MemTotal")) * 100 : 0
}
const cpu = every(2, readCpu)
const memory = every(2, readMemory)
const temperature = every(2, cpuTemperature)

const song = every(1, () => {
    const player = activePlayer.peek()
    return player && player.length > 0 ? (player.position / player.length) * 100 : 0
})

type Live = { get: () => number; unit?: string; most: number }

const percent = (get: () => number): Live => ({ get, most: 100 })

const LIVE: Record<string, Live> = {
    "hour-hand": { get: () => 120 + daySeconds() / 120, unit: "deg", most: 120 + DAY / 120 },
    "minute-hand": { get: () => daySeconds() / 10, unit: "deg", most: DAY / 10 },
    "second-hand": { get: () => daySeconds() * 6, unit: "deg", most: DAY * 6 },
    "hour": { get: () => now().get_hour(), most: 23 },
    "minute": { get: () => now().get_minute(), most: 59 },
    "second": { get: () => now().get_second(), most: 59 },
    "battery": percent(() => batteryPercent() * 100),
    "volume": percent(() => (speakerMuted() ? 0 : speakerVolume() * 100)),
    "brightness": percent(() => brightness() * 100),
    "cpu": percent(cpu),
    "memory": percent(memory),
    "temperature": percent(temperature),
    "song": percent(song),
}

const valueOf = ({ get, most }: Live) => {
    const value = get()
    return Number.isFinite(value) ? Math.min(most, Math.max(0, value)) : 0
}

// --- in a style ---------------------------------------------------------------------------------

/** Another one each time, so that no style can give a live value to the others. */
const MARK = `-live${GLib.uuid_string_random().slice(0, 8)}`
const USES = new RegExp(`var\\(--([\\w-]+)${MARK}\\)`, "g")

/** What var(--name) becomes, null when there is no such live value. */
export function liveVar(name: string): string | null {
    if (name.endsWith(MARK)) return `var(--${name})`
    return Object.hasOwn(LIVE, name) ? `var(--${name}${MARK})` : null
}

export const usedIn = (css: string) => new Set([...css.matchAll(USES)].map((m) => m[1]))
/** As it was written */
export const withoutMarks = (css: string) => css.replaceAll(MARK, "")

/** The style with numbers instead of the values: at their least, in the middle and at their most. */
export const samples = (css: string) =>
    css.includes(MARK) ? [0.5, 0, 1].map((share) => css.replace(USES, (_, name) => `${LIVE[name].most * share}${LIVE[name].unit ?? ""}`)) : [css]

const FUNCTIONS = /^(calc|min|max|clamp|abs|sin|cos|var|alpha|mix|color-mix|rgba?|hsla?|oklch|oklab|rotate[xyz3d]*|scale[xyz3d]*|translate[xyz3d]*|skew[xy]?|perspective|(repeating-)?(linear|radial|conic)-gradient|cubic-bezier|steps|blur|brightness|contrast|drop-shadow|grayscale|hue-rotate|invert|opacity|saturate|sepia|)$/i
/** More could become a number without an end, which GTK crashes with */
const MAX_TIMES = 8

function problemWith(written: string) {
    const line = written.replace(/#[\da-f]{3,8}\b/gi, "red")
    if (/\/(?!\s*\d{0,4}\.?\d{0,3}[1-9])/.test(line)) return "You can only divide a live value by a number"
    if (/\d{5,}|\d[\d.]*e[+-]?\d|\b(infinity|nan)\b/i.test(line.replace(USES, ""))) return "You can only use numbers up to 9999 with a live value"
    if ((line.match(/[*/]/g)?.length ?? 0) > MAX_TIMES) return `You can only use * and / ${MAX_TIMES} times in a line with a live value`
    const wrong = [...line.matchAll(/([\w-]*)\(/g)].find(([, name]) => !FUNCTIONS.test(name))
    return wrong ? `You can't use ${wrong[1]}() with a live value` : ""
}

/** Without lines that could make GTK crash at some value */
export function checkLive(css: string, onProblem: (text: string) => void): string {
    if (!css.includes(MARK)) return css
    let isLeftOut = false
    return css
        .split(/([;{}])/)
        .map((line) => {
            // Its ; goes too, or GTK misses something before it.
            if (isLeftOut && line === ";") return (isLeftOut = false), ""
            const problem = line.includes(MARK) ? problemWith(line) : ""
            if (problem) onProblem(`${problem}: ${withoutMarks(line).trim().replace(/\s+/g, " ").slice(0, 80)}`)
            isLeftOut = problem !== ""
            return problem ? line.replace(/[^\n]/g, "") : line
        })
        .join("")
}

// --- on the screen ------------------------------------------------------------------------------

const provider = new Gtk.CssProvider()
const users = new Map<string, Set<string>>()
let stop: (() => void) | null = null
let current = ""

function attach(window: Gtk.Window) {
    window.get_style_context().add_provider(provider, Gtk.STYLE_PROVIDER_PRIORITY_USER + 1000)
}

let attached = false
function attachToAll() {
    if (attached) return
    attached = true
    app.get_windows().forEach(attach)
    app.connect("window-added", (_, window: Gtk.Window) => attach(window))
}

/** Reads what the styles use from now on. `who` is any name for them, and an empty set ends it. */
export function useLive(who: string, names: Set<string>) {
    if (names.size) users.set(who, names)
    else users.delete(who)
    const all = [...new Set([...users.values()].flatMap((set) => [...set]))].sort()
    if (all.join() === current) return
    current = all.join()
    stop?.()
    stop = null
    if (!all.length) return
    attachToAll()
    const css = createComputed(
        () => `window { ${all.map((name) => `--${name}${MARK}: ${Math.round(valueOf(LIVE[name]) * 10) / 10}${LIVE[name].unit ?? ""};`).join(" ")} }`,
    )
    const show = () => provider.load_from_string(css.peek())
    stop = css.subscribe(show)
    show()
}

// --- in a text ----------------------------------------------------------------------------------

const player = (read: (p: AstalMpris.Player) => string) => () => {
    const p = activePlayer()
    // Read again each second, which is enough for a title.
    now()
    return p ? oneLine(read(p)) : ""
}

const TEXTS: Record<string, () => string> = {
    time: () => now().format(shortTime()) ?? "",
    title: player((p) => p.title),
    artist: player((p) => p.artist),
    album: player((p) => p.album),
}

/** Fills in "[battery]" and "%H:%M". `isPrivate` leaves out what you listen to. */
export function liveText(text: string, isPrivate: Accessor<boolean>): Accessor<string> {
    return createComputed(() =>
        text.replace(/%[-_0^#:EO]*[a-zA-Z%]|\[([a-z-]+)\]/g, (all, name?: string) => {
            if (!name) return now().format(all) ?? all
            if (Object.hasOwn(TEXTS, name)) return name !== "time" && isPrivate() ? "" : TEXTS[name]()
            return Object.hasOwn(LIVE, name) ? String(Math.round(valueOf(LIVE[name]))) : all
        }),
    )
}

/** Names that a text can have, for telling about typos */
export const isLiveText = (name: string) => Object.hasOwn(TEXTS, name) || Object.hasOwn(LIVE, name)
