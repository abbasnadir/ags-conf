// Room for pictures next to a bar, such as plants that hang from it. It's empty until a style fills it, see "Next to the
// bars" in docs/css.md. The strip pushes windows away, and everything else lies over them. All of it is only to look at:
// the window looks where the mouse is, so that buttons of the bar work under a leaf.
import { Astal, Gtk } from "ags/gtk4"
import Cairo from "cairo"
import GLib from "gi://GLib"
import LayerShell from "gi://Gtk4LayerShell"
import { createComputed, onCleanup } from "gnim"
import { hstate, json } from "../shared/lib/hyprland"
import { timeout } from "../shared/lib/util"
import { decor } from "../shared/services/look/css/custom-css"
import { inspecting, PARTS, placeOf as placeOfPart, played, pointed, setPointed } from "../shared/services/look/decor"
import { popupOpen } from "../shared/services/popups"
import { animated } from "../shared/settings/animations"
import { BARS, Edge } from "../shared/settings/bar"

/** Milliseconds between two looks at where the mouse is, only while it is on a part */
const LOOK = 200
/** A finger doesn't move the mouse, so a part that was tapped stays away this long. */
const TAPPED = 4000
/** Until the parts have their size after windows opened or closed */
const SETTLED = 1500
/** How long .shaken stays */
const SHAKEN = 1400
/** The same for .released */
const RELEASED = 3800
/** How long a picture shows what it does after that was picked in Customize, and how long its new style takes to get there */
const PLAYED = 1600
const PICKED = 300
/** Until one that was behind the bar is in front of it */
const OUT = 900

const customizes = popupOpen("settings")

const usesDecor = decor((d) => d.used)

type Bounds = { x: number; y: number; width: number; height: number }
type Layers = Record<string, { levels: Record<string, { x: number; y: number; w: number; h: number; namespace: string }[]> }>

/** Where the window of a bar is on all screens together */
async function placeOf(win: Gtk.Window, monitor: string, edge: Edge) {
    const levels = (await json<Layers>("layers"))?.[monitor]?.levels ?? {}
    const bars = Object.values(levels).flat().filter((l) => l.namespace === "ags-bar" && l.h === win.get_height())
    return bars.sort((a, b) => (edge === "top" ? a.y - b.y : b.y - a.y))[0]
}

export function Decor({ edge, monitor, bar }: { edge: Edge; monitor: string; bar: Gtk.Widget }) {
    const isTop = edge === "top"
    const groups = ["left", "center", "right"] as const
    const shapes: Gtk.Widget[] = []
    /** The mouse is on them, so they let it through to the window below. */
    const touched = new Set<Gtk.Widget>()
    const released = new Map<Gtk.Widget, ReturnType<typeof setTimeout>>()
    let box: Gtk.Widget
    let strip: Gtk.Widget
    let front: Gtk.Widget
    let ground: Gtk.Widget
    const window = () => box.get_root() as Astal.Window | null

    const boundsOf = (part: Gtk.Widget, win: Gtk.Window) => {
        const [ok, rect] = part.get_mapped() ? part.compute_bounds(win) : [false, null]
        if (!ok || rect!.get_width() < 1 || rect!.get_height() < 1) return null
        return { x: Math.floor(rect!.get_x()), y: Math.floor(rect!.get_y()), width: Math.ceil(rect!.get_width()), height: Math.ceil(rect!.get_height()) }
    }

    /** Which parts of the window take the mouse, and how much room it keeps free from other windows */
    function update() {
        const win = window()
        const surface = win?.get_surface()
        if (!win || !surface || !bar.get_height()) return
        if (!usesDecor.peek()) {
            LayerShell.auto_exclusive_zone_enable(win)
            surface.set_input_region(null as unknown as Cairo.Region)
            return win.queue_draw()
        }
        const zone = bar.get_height() + (strip.get_visible() ? strip.get_height() : 0)
        if (LayerShell.get_exclusive_zone(win) !== zone) LayerShell.set_exclusive_zone(win, zone)
        const region = new Cairo.Region()
        for (const part of [bar, ...(decor.peek().touch || inspecting.peek() ? shapes.filter((s) => !touched.has(s)) : [])]) {
            const bounds = boundsOf(part, win)
            if (bounds) region.unionRectangle(bounds)
        }
        surface.set_input_region(region)
        // It's only sent along with a frame.
        win.queue_draw()
    }

    let frames = 0
    /** Sizes are only right some frames after a change. */
    function updateSoon() {
        const running = frames > 0
        frames = 4
        if (running) return
        box.get_parent()!.add_tick_callback(() => {
            update()
            return --frames > 0 ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE
        })
    }

    /** The mouse or a finger is somewhere in the window. */
    function touchAt(x: number, y: number, first = LOOK) {
        const win = window()
        if (!win || !decor.peek().touch || inspecting.peek()) return
        const own = boundsOf(bar, win)
        if (own && y >= own.y && y < own.y + own.height) return
        for (const shape of shapes) {
            const at = boundsOf(shape, win)
            if (at && x >= at.x && y >= at.y && x < at.x + at.width && y < at.y + at.height) void touch(shape, at, x - at.x, first)
        }
    }

    async function touch(shape: Gtk.Widget, bounds: Bounds, x: number, first: number) {
        const win = window()
        const part = shape.get_parent()!
        if (!win || touched.has(shape)) return
        touched.add(shape)
        clearTimeout(released.get(part)!)
        for (const name of ["released", "from-left", "from-right"]) part.remove_css_class(name)
        const side = x < bounds.width / 2 ? "from-left" : "from-right"
        part.add_css_class("touched")
        part.add_css_class(side)
        update()
        const place = await placeOf(win, monitor, edge)
        const isOn = async () => {
            const mouse = await json<{ x: number; y: number }>("cursorpos")
            if (!mouse || !place) return false
            const [mx, my] = [mouse.x - place.x - bounds.x, mouse.y - place.y - bounds.y]
            return mx > -8 && my > -8 && mx < bounds.width + 8 && my < bounds.height + 8
        }
        const look = (wait = LOOK) =>
            timeout(wait, async () => {
                if (shape.get_mapped() && (await isOn())) return look()
                touched.delete(shape)
                part.remove_css_class("touched")
                part.add_css_class("released")
                const calm = () => ["released", side].forEach((name) => part.remove_css_class(name))
                released.set(part, setTimeout(calm, animated(RELEASED).peek()))
                update()
            })
        look(first)
    }

    /** Customize lies over the pictures, so the window doesn't notice the mouse until it closes. */
    let following = false
    async function follow() {
        const win = window()
        if (following || !win || !customizes.peek()) return
        following = true
        const place = await placeOf(win, monitor, edge)
        const look = async () => {
            if (!place || !customizes.peek() || !box.get_mapped()) return void (following = false)
            const mouse = decor.peek().touch ? await json<{ x: number; y: number }>("cursorpos") : null
            if (mouse) touchAt(mouse.x - place.x, mouse.y - place.y)
            timeout(LOOK, look)
        }
        void look()
    }

    let watched: Gtk.Widget | null = null
    function watch(win: Gtk.Window) {
        if (watched === win) return
        watched = win
        const motion = new Gtk.EventControllerMotion({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
        motion.connect("enter", (_, x, y) => touchAt(x, y))
        motion.connect("motion", (_, x, y) => touchAt(x, y))
        win.add_controller(motion)
        const tap = new Gtk.GestureClick({ touchOnly: true, propagationPhase: Gtk.PropagationPhase.CAPTURE })
        tap.connect("pressed", (_, _n, x, y) => touchAt(x, y, TAPPED))
        win.add_controller(tap)
    }

    const parts = (group: string) => (
        <box class={`decor-${group}`} valign={isTop ? Gtk.Align.START : Gtk.Align.END}>
            {PARTS.map((n) => (
                <overlay class={`decor-part part-${n}`} valign={isTop ? Gtk.Align.START : Gtk.Align.END}>
                    <box class="decor-shape" $={(self) => shapes.push(self)} />
                    <box $type="overlay" class="decor-drop" halign={Gtk.Align.CENTER} valign={isTop ? Gtk.Align.END : Gtk.Align.START} />
                </overlay>
            ))}
        </box>
    )

    const strips = [<box class="decor-strip" $={(self) => (strip = self)} />, <box class="decor-over" />]

    return (
        <overlay
            class={BARS[edge].style.get((s) => `decor ${edge} ${s}`)}
            visible={usesDecor}
            canTarget={false}
            hexpand
            $={(self) => {
                box = self
                for (const layer of [front, ground]) self.set_measure_overlay(layer, true)
                self.connect("map", updateSoon)
                self.connect("realize", () => {
                    watch(window()!)
                    const surface = window()?.get_surface()
                    const id = surface?.connect("layout", updateSoon)
                    if (id) onceGone(self, () => surface!.disconnect(id))
                })
                onCleanup(
                    decor.subscribe(() => {
                        // GTK windows don't shrink by themselves.
                        window()?.set_default_size(1, 1)
                        updateSoon()
                    }),
                )
                onCleanup(inspecting.subscribe(update))
                const isOverWindows = createComputed(() => {
                    const { monitors, clients } = hstate()
                    const m = monitors.find(({ name }) => name === monitor)
                    return clients.some((c) => c.workspace.name === (m?.specialWorkspace.name || m?.activeWorkspace.name))
                })
                /** In Customize, a picture comes out from behind the bar while it's changed. Otherwise nobody would see the change. */
                let isOut = false
                /** The one where what it does while windows are open was picked last. That stays on the screen, and a click also leaves the row for a moment. */
                let kept = ""
                let left = 0
                const setOverWindows = () => {
                    if (isOverWindows.peek() && !isOut) self.add_css_class("over-windows")
                    else self.remove_css_class("over-windows")
                    if (usesDecor.peek()) timeout(SETTLED, update)
                }
                setOverWindows()
                onCleanup(
                    pointed.subscribe(() => {
                        const [at, group, n] = placeOfPart(pointed.peek())
                        if (!pointed.peek()) left = Date.now()
                        else if (pointed.peek() !== kept || Date.now() - left > 1000) kept = ""
                        isOut = at === edge && !kept
                        setOverWindows()
                        const place = at === edge ? groups.indexOf(group) * PARTS.length + Number(n) - 1 : -1
                        shapes.forEach((shape, i) => (i === place ? shape.add_css_class("pointed") : shape.remove_css_class("pointed")))
                    }),
                )
                onCleanup(customizes.subscribe(() => (customizes.peek() ? void follow() : setPointed(""))))
                onCleanup(
                    played.subscribe(() => {
                        const { key, what } = played.peek()!
                        const [at, group, n] = placeOfPart(key)
                        if (at !== edge) return
                        const wasBehind = self.has_css_class("over-windows")
                        kept = what === "windows" ? key : ""
                        isOut = !kept && pointed.peek() === key
                        setOverWindows()
                        if (what === "size") return
                        timeout(PICKED + (what === "mouse" && wasBehind ? animated(OUT).peek() : 0), () => {
                            const shape = shapes[groups.indexOf(group) * PARTS.length + Number(n) - 1]
                            const bounds = window() && boundsOf(shape, window()!)
                            if (what === "windows") {
                                self.add_css_class("over-windows")
                                timeout(PLAYED, setOverWindows)
                            } else if (bounds) void touch(shape, bounds, 0, PLAYED)
                        })
                    }),
                )
                onCleanup(isOverWindows.subscribe(setOverWindows))
                // Another shape of the bar replaces all classes.
                onCleanup(BARS[edge].style.get.subscribe(() => timeout(0, setOverWindows)))
                const shown = createComputed(() => {
                    const m = hstate().monitors.find(({ name }) => name === monitor)
                    return `${m?.activeWorkspace.name} ${m?.specialWorkspace.name}`
                })
                let before = shown.peek()
                let calm: ReturnType<typeof setTimeout> | null = null
                onCleanup(
                    shown.subscribe(() => {
                        const isFirst = before.startsWith("undefined")
                        if (shown.peek() === before) return
                        before = shown.peek()
                        if (isFirst || calm || !usesDecor.peek() || !animated(1).peek()) return
                        self.add_css_class("shaken")
                        calm = setTimeout(() => {
                            calm = null
                            self.remove_css_class("shaken")
                        }, animated(SHAKEN).peek())
                    }),
                )
            }}
        >
            <box hexpand />
            <box
                $type="overlay"
                orientation={Gtk.Orientation.VERTICAL}
                valign={isTop ? Gtk.Align.START : Gtk.Align.END}
            >
                {isTop ? strips : strips.reverse()}
            </box>
            <Gtk.ScrolledWindow
                $type="overlay"
                class="decor-front"
                $={(self) => (front = self)}
                // Too many or too wide parts would push the items of the bar off the screen.
                hscrollbarPolicy={Gtk.PolicyType.EXTERNAL}
                vscrollbarPolicy={Gtk.PolicyType.NEVER}
                hexpand
            >
                <centerbox class="decor-parts" valign={isTop ? Gtk.Align.START : Gtk.Align.END}>
                    <box $type="start">{parts(groups[0])}</box>
                    <box $type="center">{parts(groups[1])}</box>
                    <box $type="end">{parts(groups[2])}</box>
                </centerbox>
            </Gtk.ScrolledWindow>
            <box $type="overlay" class="decor-ground" valign={isTop ? Gtk.Align.START : Gtk.Align.END} $={(self) => (ground = self)} />
        </overlay>
    )
}

/** Runs something once when the widget loses its window. */
function onceGone(widget: Gtk.Widget, end: () => void) {
    const id = widget.connect("unrealize", () => {
        widget.disconnect(id)
        end()
    })
}
