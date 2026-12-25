// Waves or bars around the cover that move with the music.
import { Gtk } from "ags/gtk4"
import AstalMpris from "gi://AstalMpris"
import GLib from "gi://GLib"
import { Accessor, createBinding, createComputed, onCleanup } from "gnim"
import { parseHex } from "../../lib/color"
import { BANDS, bands, settle, watchMusic } from "../../services/desktop/visualizer"
import { palette } from "../../services/look/palette"
import { settings } from "../../settings/options"

const POINTS = 72
const BARS = 80
/** Space for the waves on each side of the cover */
const ROOM = 48
const TURN = 2 * Math.PI

/** Loudness at a position around the circle: low notes at the bottom, the same on both sides. */
function level(u: number) {
    const x = (u < 0.5 ? u * 2 : 2 - u * 2) * (BANDS - 1)
    const i = Math.min(BANDS - 2, Math.floor(x))
    return bands[i] + (bands[i + 1] - bands[i]) * (x - i)
}

type Rgb = [number, number, number]
function rgb(name: string): Rgb {
    const n = parseInt((parseHex(palette.peek()[name] ?? "") ?? "#888888").slice(1), 16)
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/** Closed curve that is `height(u)` away from a circle. */
function blob(cr: any, center: number, radius: number, turn: number, height: (u: number) => number) {
    const at = (i: number) => {
        const u = (i % POINTS) / POINTS
        const a = Math.PI / 2 + turn + u * TURN
        const r = radius + height(u)
        return [center + r * Math.cos(a), center + r * Math.sin(a)]
    }
    let [x, y] = at(0)
    const [lx, ly] = at(POINTS - 1)
    let mx = (lx + x) / 2
    let my = (ly + y) / 2
    cr.moveTo(mx, my)
    for (let i = 0; i < POINTS; i++) {
        const [nx, ny] = at(i + 1)
        const ex = (x + nx) / 2
        const ey = (y + ny) / 2
        cr.curveTo(mx + ((x - mx) * 2) / 3, my + ((y - my) * 2) / 3, ex + ((x - ex) * 2) / 3, ey + ((y - ey) * 2) / 3, ex, ey)
        ;[x, y, mx, my] = [nx, ny, ex, ey]
    }
    cr.closePath()
}

function drawWaves(cr: any, center: number, radius: number, time: number) {
    const layers: [string, number, number, number][] = [
        ["tertiary", 0.28, 1, 0.35],
        ["secondary", 0.38, 0.72, -0.25],
        ["primary", 0.5, 0.55, 0.12],
    ]
    for (const [color, alpha, scale, speed] of layers) {
        // a slow ripple, so quiet parts aren't dead straight
        const ripple = (u: number) => 1.5 * Math.sin(u * TURN * 6 + time * 2 * Math.sign(speed)) * scale
        blob(cr, center, radius, Math.sin(time * speed) * 0.5, (u) => 4 + ripple(u) + level(u) * (ROOM - 10) * scale)
        cr.setSourceRGBA(...rgb(color), alpha)
        cr.fill()
    }
}

function drawBars(cr: any, center: number, radius: number) {
    const [r1, g1, b1] = rgb("primary")
    const [r2, g2, b2] = rgb("tertiary")
    cr.setLineWidth(3)
    cr.setLineCap(1)
    for (let i = 0; i < BARS; i++) {
        const u = i / BARS
        const l = level(u)
        const a = Math.PI / 2 + u * TURN
        const from = radius + 7
        const to = from + 1 + l * (ROOM - 12)
        cr.setSourceRGBA(r1 + (r2 - r1) * l, g1 + (g2 - g1) * l, b1 + (b2 - b1) * l, 0.45 + 0.55 * l)
        cr.moveTo(center + from * Math.cos(a), center + from * Math.sin(a))
        cr.lineTo(center + to * Math.cos(a), center + to * Math.sin(a))
        cr.stroke()
    }
}

/** Rings around a round cover that move with the music. */
export default function Waves({ p, open }: { p: AstalMpris.Player; open: Accessor<boolean> }) {
    const { waves, coverSize } = settings.media
    const status = createBinding(p, "playbackStatus")
    const playing = createComputed(() => status() === AstalMpris.PlaybackStatus.PLAYING && open() && waves() !== "off")
    let area: Gtk.DrawingArea
    let stop: (() => void) | null = null
    let settling: number | null = null

    const endSettling = () => {
        if (settling !== null) GLib.source_remove(settling)
        settling = null
    }
    const sync = () => {
        if (playing.peek()) {
            endSettling()
            stop ??= watchMusic(() => area.queue_draw())
            return
        }
        stop?.()
        stop = null
        if (settling === null && open.peek()) {
            settling = GLib.timeout_add(GLib.PRIORITY_DEFAULT_IDLE, 33, () => {
                const moving = settle()
                area.queue_draw()
                if (moving) return GLib.SOURCE_CONTINUE
                settling = null
                return GLib.SOURCE_REMOVE
            })
        }
    }
    onCleanup(playing.subscribe(sync))
    onCleanup(waves.get.subscribe(() => area.queue_draw()))
    onCleanup(palette.subscribe(() => area.queue_draw()))
    onCleanup(() => {
        endSettling()
        stop?.()
    })

    return (
        <drawingarea
            class="media-waves"
            widthRequest={coverSize.get((s) => s + ROOM * 2)}
            heightRequest={coverSize.get((s) => s + ROOM * 2)}
            $={(self) => {
                area = self
                self.set_draw_func((_, cr: any, w, h) => {
                    const center = Math.min(w, h) / 2
                    const radius = coverSize.peek() / 2
                    if (waves.peek() === "waves") drawWaves(cr, center, radius, GLib.get_monotonic_time() / 1e6)
                    else if (waves.peek() === "bars") drawBars(cr, center, radius)
                    cr.$dispose()
                })
                sync()
            }}
        />
    )
}
