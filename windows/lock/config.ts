// Turns the options in Customize > Lock screen into a config for hyprlock.
// hyprlock runs text that starts with "cmd[" and fills in "$NAME", so nothing that a person, a theme or a song title
// can choose may get in there as it is: use plain() for text, and a file for everything that changes.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import { createState } from "gnim"
import { parseHex } from "../../shared/lib/color"
import { hstate } from "../../shared/lib/hyprland"
import { isPicture, squareImage } from "../../shared/lib/pictures/image"
import { clamp, privateDir, readText, writeText } from "../../shared/lib/util"
import { USUAL_WEIGHT } from "../../shared/services/look/fonts/fonts"
import { palette } from "../../shared/services/look/palette"
import { animated, lockCurve } from "../../shared/settings/animations"
import { shortTime } from "../../shared/settings/clock"
import { settings } from "../../shared/settings/options"
import { face, realName } from "./user"
import { gradientPicture } from "./gradient"

const { lock } = settings

/** Only you can look into it */
const FOLDER = `${GLib.get_user_runtime_dir()}/ags-shell-lock`
export const CONFIG = `${FOLDER}/hyprlock.conf`

/** The folder is part of commands and of the config, where other characters mean something. */
const folderWorks = /^[\w./-]+$/.test(FOLDER)

type Values = Record<string, string | number | boolean>

const block = (name: string, values: Values) =>
    `${name} {\n${Object.entries(values)
        .map(([key, value]) => `    ${key} = ${value}\n`)
        .join("")}}\n`

/** Letters and numbers stay, everything else becomes its number. Two # are one, because one starts a comment. */
const plain = (text: string) => text.replace(/[^\p{L}\p{N} ]/gu, (c) => `&##${c.codePointAt(0)};`)

const fontName = (name: string) => name.replace(/[^\p{L}\p{N} ._+&-]/gu, "").trim()

function rgba(color: string, opacity = 1) {
    const alpha = Math.round(clamp(opacity, 0, 1) * 255)
    return `rgba(${(parseHex(color) ?? "#ffffff").slice(1)}${alpha.toString(16).padStart(2, "0")})`
}

/** Links to a file under a name without special characters. */
function link(path: string, name: string) {
    const type = path.match(/\.(png|jpe?g|webp|bmp|avif|jxl|gif|svg)$/i)?.[0].toLowerCase() ?? ""
    const target = `${FOLDER}/${name}${type}`
    GLib.unlink(target)
    Gio.File.new_for_path(target).make_symbolic_link(path, null)
    return target
}

function colors() {
    const c = palette.peek()
    const own = (value: string) => parseHex(value)
    const text = own(lock.textColor.peek()) ?? c.on_surface ?? "#ffffff"
    const filled = lock.fieldStyle.peek() === "filled"
    const fieldText = own(lock.fieldText.peek()) ?? (filled ? (c.on_surface ?? "#ffffff") : (own(lock.textColor.peek()) ?? "#ffffff"))
    return {
        text,
        clock: own(lock.clockColor.peek()) ?? own(lock.textColor.peek()) ?? "#ffffff",
        field: own(lock.fieldColor.peek()) ?? c.surface_container_high ?? "#202020",
        fieldText,
        line: own(lock.fieldColor.peek()) ?? fieldText,
        error: c.error ?? "#ff6b5e",
        warning: c.tertiary ?? "#f4c542",
        accent: c.primary ?? "#8ab4f8",
        surface: c.surface_container ?? "#202020",
        onSurface: c.on_surface ?? "#ffffff",
        avatar: c.primary_container ?? "#303030",
        onAvatar: c.on_primary_container ?? "#ffffff",
        back: own(lock.color.peek()) ?? c.surface_dim ?? "#101010",
        back2: own(lock.color2.peek()),
    }
}

/** The default takes almost a second for each letter you type, so it seems to do nothing. */
function animations() {
    const speed = animated(1000).peek() / 1000
    if (!speed) return block("animations", { enabled: false })
    // It can't go further than the end and back.
    const curve = lockCurve().map((v) => clamp(v, 0, 1))
    // In tenths of a second
    const line = (name: string, time: number, how: string) => `    animation = ${name}, 1, ${(time * speed).toFixed(2)}, ${how}\n`
    return (
        `animations {\n    bezier = shell, ${curve.join(", ")}\n` +
        line("inputFieldDots", 0.8, "linear") +
        line("inputFieldColors", 1.5, "shell") +
        line("inputFieldWidth", 2, "shell") +
        line("fadeIn", 2.5, "shell") +
        line("fadeOut", 2, "shell") +
        "}\n"
    )
}

/** What all screens share */
function general() {
    const chosen = lock.picture.peek()
    const picture = chosen === "wallpaper" ? settings.wallpaper.current.peek() : chosen
    const { back, back2 } = colors()
    const gradient = !picture && back2 ? gradientPicture(back, back2, `${FOLDER}/gradient.png`) : ""
    const path = isPicture(picture) ? link(picture, "picture") : gradient
    const blur = path && !gradient ? lock.blur.peek() : 0
    return [
        "# Made by the shell each time it locks, from Customize > Lock screen. Changes here are lost.\n",
        animations(),
        lock.fingerprint.peek() && block("auth", { "fingerprint:enabled": true }),
        block("background", {
            monitor: "",
            ...(path && { path }),
            color: rgba(back),
            blur_passes: blur ? 3 : 0,
            blur_size: Math.max(1, Math.round(blur / 4)),
            noise: 0,
            contrast: 1,
            brightness: 1,
            vibrancy: 0,
            zindex: -1,
        }),
        block("shape", { monitor: "", size: "100%, 100%", color: rgba("#000000", lock.darkness.peek()), zindex: 0 }),
    ].filter(Boolean)
}

/** Something in the column in the middle. `draw` gets the place of its center, or of its edge when it is split. */
type Part = { height: number; gap: number; draw: (place: Values) => string }

/** Line height of the font compared to its size */
const LINE = 1.27
const ICON_LINE = 1.2
const FIELD_HEIGHT = 50
const ICONS = "Material Symbols Rounded"

/** Height of the clock that the shell draws itself, with date and text, or null while hyprlock draws it. See LockClock.tsx. */
let ownClock: (() => number | null) | null = null
export const setOwnClock = (height: typeof ownClock) => void (ownClock = height)

const ROOM = "# Room for the clock of the shell: "
const [clockRoom, setClockRoom] = createState<number | null>(null)
/**
 * The height that the config has left for that clock, or null when hyprlock draws one. It comes from the config, because
 * hyprlock can be older than the shell, and the styles can be others by now.
 */
export { clockRoom }
export function readClockRoom() {
    const line = readText(CONFIG)?.split("\n").find((l) => l.startsWith(ROOM))
    setClockRoom(line ? Number(line.slice(ROOM.length)) || null : null)
}

/** The name of a font with its weight, 0 = the usual one */
function styled(family: string, weight: number, isItalic: boolean) {
    if (!weight && !isItalic) return family
    const font = new Pango.FontDescription()
    font.set_family(family)
    if (weight) font.set_weight(weight)
    if (isItalic) font.set_style(Pango.Style.ITALIC)
    return font.to_string()
}

/** hyprlock cuts off what leans out of its text, so slanted letters need some room on both sides. */
const roomy = (text: string) => (settings.theme.fontItalic.peek() ? text.replace(/^.*$/gm, "\u2009$&\u2009") : text)

/** Sizes are in pixels of the screen, so they grow with its scale. `onClock` gets the place that is left for `ownHeight`. */
function widgets(monitor: string, scale: number, squareFace: string, ownHeight: number | null, onClock?: (place: Values) => void) {
    const c = colors()
    const px = (value: number) => Math.round(value * scale)
    /** Pango wants points */
    const pt = (value: number) => Math.max(1, Math.round(value * scale * 0.75))
    const family = fontName(settings.theme.font.peek()) || "Google Sans Flex"
    const [weight, isItalic] = [Number(settings.theme.fontWeight.peek()), settings.theme.fontItalic.peek()]
    const font = styled(family, weight, isItalic)
    const label = (text: string, size: number, color: string, values: Values) =>
        block("label", { monitor, text, font_size: pt(size), font_family: font, color, text_align: "center", zindex: 2, ...values })
    const icon = (name: string, size: number, color: string, values: Values) =>
        label(name, size, color, { font_family: ICONS, ...values })

    const top: Part[] = []
    if (ownHeight) top.push({ height: ownHeight, gap: 0, draw: (place) => (onClock?.(place), "") })
    const isUsual = ownHeight === null
    if (isUsual && lock.clock.peek()) {
        const size = lock.clockSize.peek()
        const stacked = lock.clockStyle.peek() === "stacked"
        top.push({
            height: size * LINE * (stacked ? 1.7 : 1),
            gap: 0,
            draw: (place) =>
                label(`cmd[update:1000] date +"$(cat ${FOLDER}/time)"`, size, rgba(c.clock), {
                    // Its weight is in the text, see writeFormats.
                    font_family: styled(fontName(lock.clockFont.peek()) || family, 0, isItalic),
                    shadow_passes: 2,
                    shadow_size: 6,
                    shadow_color: rgba("#000000", 0.5),
                    ...place,
                }),
        })
    }
    if (isUsual && lock.date.peek()) {
        const size = lock.dateSize.peek()
        const text = `cmd[update:20000] date +"$(cat ${FOLDER}/date)"`
        top.push({ height: size * LINE, gap: 0, draw: (place) => label(text, size, rgba(c.text, 0.9), place) })
    }
    const own = lock.text.peek().trim()
    if (isUsual && own) {
        const height = own.split("\n").length * 16 * LINE
        top.push({ height, gap: 10, draw: (place) => label(roomy(plain(own)), 16, rgba(c.text, 0.9), place) })
    }

    const bottom: Part[] = []
    if (lock.avatar.peek()) {
        const size = lock.avatarSize.peek()
        const circle = (place: Values) =>
            block("shape", { monitor, size: `${px(size)}, ${px(size)}`, rounding: -1, color: rgba(c.avatar), zindex: 1, ...place })
        bottom.push({
            height: size,
            gap: 0,
            draw: (place) =>
                squareFace
                    ? block("image", { monitor, path: squareFace, size: px(size), rounding: -1, border_size: 0, zindex: 1, ...place })
                    : circle(place) + icon("person", size / 2, rgba(c.onAvatar), {
                          ...inside(place, size, (size / 2) * ICON_LINE, px),
                          font_family: `${ICONS} @FILL=1`,
                      }),
        })
    }
    if (lock.userName.peek()) {
        const name = `<span weight="${clamp(600 + (weight ? weight - USUAL_WEIGHT : 0), 100, 900)}">${roomy(plain(realName()))}</span>`
        bottom.push({ height: 18 * LINE, gap: 10, draw: (place) => label(name, 18, rgba(c.text), place) })
    }
    bottom.push({ height: FIELD_HEIGHT, gap: 10, draw: field })

    function field(place: Values) {
        const style = lock.fieldStyle.peek()
        const width = lock.fieldWidth.peek()
        const inner = style === "filled" ? rgba(c.field, lock.fieldOpacity.peek()) : rgba("#000000", 0)
        const outline = style === "underline" ? 0 : px(2)
        const box = block("input-field", {
            monitor,
            size: `${px(width)}, ${px(FIELD_HEIGHT)}`,
            outline_thickness: outline,
            inner_color: inner,
            outer_color: style === "filled" ? rgba(c.fieldText, 0.3) : rgba(c.line, parseHex(lock.fieldColor.peek()) ? 1 : 0.6),
            font_color: rgba(c.fieldText),
            font_family: font,
            check_color: rgba(c.accent),
            fail_color: rgba(c.error),
            capslock_color: rgba(c.warning),
            swap_font_color: style === "underline",
            rounding: style === "underline" ? 0 : px(lock.fieldRadius.peek()),
            dots_size: 0.26,
            dots_spacing: 0.35,
            fade_on_empty: false,
            placeholder_text: roomy(plain(lock.prompt.peek() || "Password")),
            check_text: "Checking…",
            // Also says how long you have to wait after too many wrong ones.
            fail_text: "$FAIL",
            zindex: 2,
            ...place,
        })
        if (style !== "underline") return box
        const line = { monitor, size: `${px(width)}, ${px(2)}`, color: rgba(c.line), zindex: 1 }
        return box + block("shape", { ...line, ...inside(place, FIELD_HEIGHT, 2, px, "bottom") })
    }

    const layout = lock.layout.peek()
    const x = { left: "-25%", right: "25%" }[layout as string] ?? "0"
    const height = (parts: Part[]) => parts.reduce((sum, p, i) => sum + p.height + (i ? p.gap : 0), 0)
    /** Below each other. `start` is the distance from the top or the bottom, or the upper end seen from the center. */
    const column = (parts: Part[], valign: "top" | "center" | "bottom", start: number) => {
        let used = 0
        return parts.map((part, i) => {
            used += i ? part.gap : 0
            const upper = used
            used += part.height
            const y = {
                top: -(start + upper),
                center: start - upper - part.height / 2,
                bottom: start + height(parts) - used,
            }[valign]
            return part.draw({ halign: "center", valign, position: `${x}, ${px(y)}` })
        })
    }

    const result: string[] = []
    if (layout === "split") {
        result.push(...column(top, "top", 100), ...column(bottom, "bottom", 100))
    } else {
        if (top.length) bottom[0].gap = 36
        const all = [...top, ...bottom]
        result.push(...column(all, "center", height(all) / 2))
    }

    return result
}

/** Where the middle of the shell's own clock is, seen from the middle of the screen: `x` in shares of its width, `y` in pixels */
export function clockPlace(screenHeight: number, height: number) {
    let place: Values = {}
    widgets("", 1, "", height, (p) => (place = p))
    const [x, y] = String(place.position ?? "0, 0").split(", ").map(parseFloat)
    return { x: x / 100, y: place.valign === "top" ? height / 2 - y - screenHeight / 2 : -y }
}

/** Moves the place of a box to that of something smaller in the middle of it, or at its bottom. */
function inside(place: Values, outer: number, inner: number, px: (v: number) => number, where: "middle" | "bottom" = "middle"): Values {
    const [x, y] = String(place.position).split(", ")
    const by = where === "middle" ? px((outer - inner) / 2) : px(outer - inner)
    const move = {
        x: { left: by, right: -by }[String(place.halign)] ?? 0,
        y: { top: -by, bottom: where === "middle" ? by : 0 }[String(place.valign)] ?? (where === "bottom" ? -by / 2 : 0),
    }
    return { ...place, position: `${x.endsWith("%") ? x : Number(x) + move.x}, ${Number(y) + move.y}` }
}

const connected = () => hstate.peek().monitors.filter((m) => /^[\w-]+$/.test(m.name))

/** Names in the config that was written last. "" is for all screens. */
let written: string[] = []

/** Whether a screen came or went that the config has nothing for, so that the password can't be seen there. */
export function isOutdated() {
    const now = connected().map((m) => m.name)
    if (!written.length || !now.length || written.includes("")) return false
    if (written.length === 1 && written[0] === lock.screen.peek()) return !now.includes(written[0])
    return now.some((name) => !written.includes(name))
}

/** Screens that get the clock and the password. The others only have the background. */
function screens(): { name: string; scale: number }[] {
    const all = connected()
    const chosen = all.filter((m) => m.name === lock.screen.peek())
    if (chosen.length) return chosen
    // Without a name it's also for screens that are plugged in later.
    const scale = all[0]?.scale ?? 1
    return all.every((m) => m.scale === scale) ? [{ name: "", scale }] : all
}

function writeFormats() {
    const time = shortTime().replace(" %p", "")
    const stacked = lock.clockStyle.peek() === "stacked"
    const weight = Number(lock.clockWeight.peek())
    // `date` gets these as text, and Pango reads what comes out.
    const shown = stacked ? time.replace("%-I", "%I").replace(":", "\n") : time
    writeText(`${FOLDER}/time`, `<span weight="${weight}"${stacked ? ' line_height="0.8"' : ""}>${roomy(shown)}</span>`)
    writeText(`${FOLDER}/date`, roomy(lock.date.peek().replace(/&/g, "&amp;").replace(/</g, "&lt;")))
}

function save(config: string) {
    if (!writeText(CONFIG, config)) throw new Error(`${CONFIG} can't be written`)
    readClockRoom()
}

/** Only a password field, for when the other one doesn't work. */
export function writePlainConfig() {
    privateDir(FOLDER)
    written = [""]
    const field = { monitor: "", size: "340, 50", fade_on_empty: false, placeholder_text: "Password", fail_text: "$FAIL" }
    save(block("background", { monitor: "", color: rgba("#101010") }) + block("input-field", field))
}

/** Writes everything that hyprlock needs. */
export function writeConfig() {
    if (!folderWorks) throw new Error(`${FOLDER} has characters that hyprlock can't use`)
    privateDir(FOLDER)
    writeFormats()
    const picture = lock.avatar.peek() ? face.peek() : ""
    const squareFace = isPicture(picture) ? link(squareImage(picture, 440), "face") : ""
    const shown = screens()
    written = shown.map((s) => s.name)
    const height = ownClock?.() ?? null
    const parts = [...general(), height ? `${ROOM}${height}\n` : "", ...shown.flatMap((s) => widgets(s.name, s.scale, squareFace, height))]
    save(parts.join("\n"))
}
