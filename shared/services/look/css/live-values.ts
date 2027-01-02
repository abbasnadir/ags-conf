// Values that change by themselves, such as var(--battery), for custom CSS. Only those that a style uses are read. GTK fills
// them in, from a tiny style on the parts that need them, so the styles themselves don't have to be loaded again each time.
import { Gtk } from "ags/gtk4"
import AstalMpris from "gi://AstalMpris"
import GLib from "gi://GLib"
import { Accessor, createBinding, createComputed, createExternal, createState, onCleanup } from "gnim"
import { localNow, readText } from "../../../lib/util"
import { activePlayer } from "../../desktop/media"
import { speakerMuted, speakerVolume } from "../../devices/audio"
import { batteryPercent, batteryPresent } from "../../devices/battery"
import { brightness } from "../../devices/brightness"
import { cpuTemperature } from "../../devices/sensors"

const every = <T>(seconds: number, read: () => T) =>
    createExternal<T>(read(), (set) => {
        const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => (set(read()), GLib.SOURCE_CONTINUE))
        set(read())
        return () => GLib.source_remove(id)
    })

const now = every(1, localNow)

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
    // So a style that warns of a low battery stays calm on a PC without one.
    "battery": percent(() => (batteryPresent() ? batteryPercent() * 100 : 100)),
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

const [barUses, setBarUses] = createState<string[]>([])
const [lockUses, setLockUses] = createState<string[]>([])
/** What the styles use, for giveLive(): on the lock screen, and in the bars and the sidebar */
export { barUses, lockUses }

/** Finds out which live values the styles need, and where. */
export function useLive(css: string) {
    const bar = new Set<string>()
    const lock = new Set<string>()
    for (const [, selectors, body] of css.includes(MARK) ? css.matchAll(/(?<![^{};])([^{};]*)\{([^{}]*)\}/g) : []) {
        const used = usedIn(body)
        // Steps of an animation don't say who uses them.
        const isStep = !/[.#a-z]/i.test(selectors.replace(/\b(from|to)\b/g, ""))
        const isLock = /\.lock-/.test(selectors)
        for (const name of used) {
            if (isLock || isStep) lock.add(name)
            if (!isLock || isStep || selectors.split(",").some((s) => !s.includes(".lock-"))) bar.add(name)
        }
    }
    const update = (now: string[], set: (names: string[]) => void, names: Set<string>) => {
        const next = [...names].sort()
        if (next.join() !== now.join()) set(next)
    }
    update(barUses.peek(), setBarUses, bar)
    update(lockUses.peek(), setLockUses, lock)
}

/**
 * Gives live values to a widget and everything inside of it, while it can be seen. GTK goes through all of that at every
 * change, so don't give a second to something big such as the Customize window.
 */
export function giveLive(widget: Gtk.Widget, uses: Accessor<string[]>) {
    const provider = new Gtk.CssProvider()
    widget.get_style_context().add_provider(provider, Gtk.STYLE_PROVIDER_PRIORITY_USER + 1000)
    let stop: (() => void) | null = null
    const end = () => {
        stop?.()
        stop = null
    }
    const update = () => {
        end()
        const names = uses.peek()
        if (!widget.get_mapped() || !names.length) return
        const css = createComputed(() => `* { ${names.map((name) => `--${name}${MARK}: ${written(name)};`).join(" ")} }`)
        let shown = ""
        const show = () => {
            if (css.peek() === shown) return
            shown = css.peek()
            provider.load_from_string(shown)
        }
        stop = css.subscribe(show)
        show()
    }
    widget.connect("map", update)
    widget.connect("unmap", end)
    onCleanup(uses.subscribe(update))
    onCleanup(end)
    update()
}
