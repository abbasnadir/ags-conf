// Loudness per pitch of whatever the speakers play, for the waves around the music player.
// Only runs while somebody draws it.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { command } from "../../lib/tools"

const RATE = 11025
/** Samples per calculation, a power of two */
const SIZE = 512
const FPS = 24
/** New samples per picture */
const HOP = Math.round(RATE / FPS)
const FRAME_MS = Math.round(1000 / FPS)
export const BANDS = 40
const LOWEST = 45
const HIGHEST = 5000

/** 0 to 1, from low to high notes */
export const bands = new Float32Array(BANDS)

const ring = new Float32Array(SIZE)
// Two samples go into one complex number, which halves the work.
const HALF = SIZE / 2
const re = new Float32Array(HALF)
const im = new Float32Array(HALF)
const cos = Float32Array.from({ length: HALF }, (_, i) => Math.cos((-2 * Math.PI * i) / SIZE))
const sin = Float32Array.from({ length: HALF }, (_, i) => Math.sin((-2 * Math.PI * i) / SIZE))
const hann = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE))
const edges = Array.from({ length: BANDS + 1 }, (_, i) =>
    Math.max(1, (LOWEST * (HIGHEST / LOWEST) ** (i / BANDS) * SIZE) / RATE),
)
let head = 0
/** Loudest recent value, so quiet songs move as much as loud ones */
let peak = 0

function fft() {
    for (let i = 1, j = 0; i < HALF; i++) {
        let bit = HALF >> 1
        for (; j & bit; bit >>= 1) j ^= bit
        j ^= bit
        if (i < j) {
            ;[re[i], re[j]] = [re[j], re[i]]
            ;[im[i], im[j]] = [im[j], im[i]]
        }
    }
    for (let len = 2; len <= HALF; len <<= 1) {
        const half = len / 2
        const step = SIZE / len
        for (let j = 0; j < half; j++) {
            const wr = cos[j * step]
            const wi = sin[j * step]
            for (let k = j; k < HALF; k += len) {
                const m = k + half
                const tr = re[m] * wr - im[m] * wi
                const ti = re[m] * wi + im[m] * wr
                re[m] = re[k] - tr
                im[m] = im[k] - ti
                re[k] += tr
                im[k] += ti
            }
        }
    }
}

/** Strength of one frequency, after fft() */
function magnitude(k: number) {
    const n = HALF - k
    const er = (re[k] + re[n]) / 2
    const ei = (im[k] - im[n]) / 2
    const or = (im[k] + im[n]) / 2
    const oi = (re[n] - re[k]) / 2
    return Math.hypot(er + or * cos[k] - oi * sin[k], ei + or * sin[k] + oi * cos[k])
}

/** Quick to rise, slow to fall */
const follow = (i: number, value: number) => (bands[i] += (value - bands[i]) * (value > bands[i] ? 0.55 : 0.16))

function analyse() {
    for (let i = 0; i < HALF; i++) {
        re[i] = ring[(head + 2 * i) % SIZE] * hann[2 * i]
        im[i] = ring[(head + 2 * i + 1) % SIZE] * hann[2 * i + 1]
    }
    fft()
    const levels: number[] = []
    for (let b = 0; b < BANDS; b++) {
        const from = Math.floor(edges[b])
        const to = Math.max(from + 1, Math.ceil(edges[b + 1]))
        let max = 0
        for (let k = from; k < to; k++) max = Math.max(max, magnitude(k))
        // high notes carry less energy
        levels.push(max * (1 + (b / BANDS) * 3))
    }
    peak = Math.max(peak * 0.994, ...levels, 0.5)
    levels.forEach((l, i) => follow(i, (l / peak) ** 0.7))
}

const listeners = new Set<() => void>()
let stopSource: (() => void) | null = null

function emit() {
    for (const fn of listeners) fn()
}

function listen(cmd: string): () => void {
    const cancel = new Gio.Cancellable()
    const proc = Gio.Subprocess.new(
        ["bash", "-c", cmd],
        Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE,
    )
    const out = proc.get_stdout_pipe()!
    let fresh = 0
    const read = () =>
        out.read_bytes_async(8192, GLib.PRIORITY_DEFAULT_IDLE, cancel, (_, res) => {
            let data: Uint8Array | null
            try {
                data = out.read_bytes_finish(res).get_data()
            } catch {
                return // stopped
            }
            if (!data?.length) return
            const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
            for (let i = 0; i + 1 < data.length; i += 2) {
                ring[head] = view.getInt16(i, true) / 32768
                head = (head + 1) % SIZE
                fresh++
            }
            if (fresh >= HOP) {
                fresh = 0
                analyse()
                emit()
            }
            read()
        })
    read()
    return () => {
        cancel.cancel()
        proc.force_exit()
    }
}

/** Moves by itself when nothing is installed that can listen. */
function pretend(): () => void {
    let t = 0
    const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT_IDLE, FRAME_MS, () => {
        t += FRAME_MS / 1000
        for (let i = 0; i < BANDS; i++) follow(i, 0.35 + 0.2 * Math.sin(t * 2.1 + i * 0.6) + 0.15 * Math.sin(t * 3.7 - i * 0.9))
        emit()
        return GLib.SOURCE_CONTINUE
    })
    return () => GLib.source_remove(id)
}

/** Calls `fn` whenever `bands` has new values. Returns a function to stop. */
export function watchMusic(fn: () => void) {
    listeners.add(fn)
    if (!stopSource) {
        const cmd = command("waves", { rate: RATE })
        stopSource = cmd ? listen(cmd) : pretend()
    }
    return () => {
        if (!listeners.delete(fn) || listeners.size) return
        stopSource?.()
        stopSource = null
        peak = 0
    }
}

/** Lets the waves sink after the music stopped; false once they are flat. */
export function settle() {
    let moving = false
    for (let i = 0; i < BANDS; i++) {
        bands[i] *= 0.82
        moving ||= bands[i] > 0.01
    }
    return moving
}
