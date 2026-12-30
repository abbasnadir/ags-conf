// Values that change by themselves, such as var(--battery), for custom CSS. Only those that a style uses are read. GTK fills
// them in, from a tiny style on the widgets that need them, so the styles themselves don't have to be loaded again each time.
import app from "ags/gtk4/app"
import { Gtk } from "ags/gtk4"
import AstalMpris from "gi://AstalMpris"
import GLib from "gi://GLib"
import { Accessor, createBinding, createComputed, createExternal, createState, onCleanup } from "gnim"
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

const song = createComputed(() => {
    const player = activePlayer()
    if (!player) return 0
    // Without music it stays where it is.
    if (createBinding(player, "playbackStatus")() === AstalMpris.PlaybackStatus.PLAYING) now()
    const length = createBinding(player, "length")()
    return length > 0 ? (player.position / length) * 100 : 0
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
const written = (name: string) => `${Math.round(valueOf(LIVE[name]) * 10) / 10}${LIVE[name].unit ?? ""}`

/** A live value as it is at this moment, null when there is no such value */
export const liveValueNow = (name: string) => (Object.hasOwn(LIVE, name) ? createComputed(() => written(name)).peek() : null)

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

/**
 * Gives live values to widgets and everything inside of them, while one of them can be seen. GTK goes through all of that at
 * every change, so a value should only go where it is used.
 */
function liveScope() {
    const provider = new Gtk.CssProvider()
    let names: string[] = []
    let mapped = 0
    let stop: (() => void) | null = null
    const update = () => {
        stop?.()
        stop = null
        if (!mapped || !names.length) return
        const css = createComputed(
            () => `* { ${names.map((name) => `--${name}${MARK}: ${written(name)};`).join(" ")} }`,
        )
        let shown = ""
        const show = () => {
            if (css.peek() === shown) return
            shown = css.peek()
            provider.load_from_string(shown)
        }
        stop = css.subscribe(show)
        show()
    }
    return {
        use(all: Iterable<string>) {
            const next = [...new Set(all)].sort()
            if (next.join() === names.join()) return
            names = next
            update()
        },
        add(widget: Gtk.Widget) {
            widget.get_style_context().add_provider(provider, Gtk.STYLE_PROVIDER_PRIORITY_USER + 1000)
            const change = (by: 1 | -1) => {
                mapped += by
                if (mapped === (by === 1 ? 1 : 0)) update()
            }
            widget.connect("map", () => change(1))
            widget.connect("unmap", () => change(-1))
            if (widget.get_mapped()) change(1)
        },
    }
}

/** For rules about the shell itself */
const everywhere = liveScope()
let attached = false
function attachToAll() {
    if (attached) return
    attached = true
    app.get_windows().forEach(everywhere.add)
    app.connect("window-added", (_, window: Gtk.Window) => everywhere.add(window))
}

/** What the rules about each widget of a style use, by the name of the widget */
const [widgetUses, setWidgetUses] = createState<Record<string, string[]>>({})

/** Finds out which live values the styles need, and where. */
export function useLive(css: string, widgets: string[]) {
    const own: Record<string, string[]> = {}
    const rest: string[] = []
    for (const [, selectors, body] of css.includes(MARK) ? css.matchAll(/([^{};]*)\{([^{}]*)\}/g) : []) {
        const used = usedIn(body)
        if (!used.size) continue
        for (const selector of selectors.split(",")) {
            const ids: string[] = selector.match(/#[\w-]+/g) ?? []
            const widget = widgets.find((name) => ids.includes(`#${name}`))
            if (widget) (own[widget] ??= []).push(...used)
            else rest.push(...used)
        }
    }
    if (rest.length) attachToAll()
    everywhere.use(rest)
    if (JSON.stringify(own) !== JSON.stringify(widgetUses.peek())) setWidgetUses(own)
}

/** Gives a widget the live values that the rules about it use. */
export function giveLive(widget: Gtk.Widget, uses: Accessor<string[]>) {
    const scope = liveScope()
    scope.add(widget)
    scope.use(uses.peek())
    onCleanup(uses.subscribe(() => scope.use(uses.peek())))
    onCleanup(() => scope.use([]))
}

export const usesOf = (name: string) => widgetUses((all) => all[name] ?? [])

// --- in a text ----------------------------------------------------------------------------------

const ofSong = (key: "title" | "artist" | "album") => () => {
    const player = activePlayer()
    return player ? oneLine(createBinding(player, key)()) : ""
}

const TEXTS: Record<string, () => string> = {
    time: () => now().format(shortTime()) ?? "",
    title: ofSong("title"),
    artist: ofSong("artist"),
    album: ofSong("album"),
}

/** Fills in "[battery]" and "%H:%M" while `isSeen`. `isPrivate` leaves out what you listen to. */
export function liveText(text: string, isPrivate: Accessor<boolean>, isSeen: Accessor<boolean>): Accessor<string> {
    let last = ""
    const filled = () =>
        text.replace(/%[-_0^#:EO]*[a-zA-Z%]|\[([a-z-]+)\]/g, (all, name?: string) => {
            if (!name) return now().format(all) ?? all
            if (Object.hasOwn(TEXTS, name)) return name !== "time" && isPrivate() ? "" : TEXTS[name]()
            return Object.hasOwn(LIVE, name) ? String(Math.round(valueOf(LIVE[name]))) : all
        })
    return createComputed(() => (isSeen() ? (last = filled()) : last))
}

/** Names that a text can have, for telling about typos */
export const isLiveText = (name: string) => Object.hasOwn(TEXTS, name) || Object.hasOwn(LIVE, name)
