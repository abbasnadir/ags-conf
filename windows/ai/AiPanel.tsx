// Window of the AI chat: moving, resizing, docking, and the Chat and Web tabs.
// How it looks is set in Customize > Backgrounds, see shared/services/look/surface-css.ts.
import app from "ags/gtk4/app"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import Cairo from "cairo"
import GLib from "gi://GLib"
import { createState, createRoot, createComputed } from "gnim"
import { evalLua, hypr } from "../../shared/lib/hyprland"
import { clamp } from "../../shared/lib/util"
import { focusedGdkMonitor } from "../../shared/services/popups"
import { registerWindow } from "../../shared/services/windows"
import { animated } from "../../shared/settings/animations"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import NativeChat from "./chat/NativeChat"
import { chatView, focusChatInput, setChatView } from "./chat/view"
import WebChat from "./web/WebChat"

const MIN_W = 400
const MIN_H = 420
/** Transparent band around the card: room for the shadow and the resize handles. */
const GAP = 10
const HANDLE = 14

type Geometry = { x: number; y: number; width: number; height: number; docked: boolean }
type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw"

let win: Astal.Window | null = null

const [visible, setVisible] = createState(false)

/** Blurs what is behind the chat. Hyprland forgets this when its config is reloaded. */
function applyBlur() {
    evalLua(
        `ags_ai_blur = ags_ai_blur or hl.layer_rule({ name = "ags-ai-blur", match = { namespace = "^ags-ai$" }, blur = true, ignore_alpha = 0.35 }) ` +
            `ags_ai_blur:set_enabled(${settings.ai.look.blur.peek()})`,
    )
}

function showAi() {
    if (!win) {
        createRoot(() => AiPanel())
        applyBlur()
        settings.ai.look.blur.get.subscribe(applyBlur)
        hypr.connect("config-reloaded", applyBlur)
    }
    if (!win || win.visible) return
    const mon = focusedGdkMonitor()
    if (mon) win.gdkmonitor = mon
    win.visible = true
}

function hideAi() {
    if (win) win.visible = false
}

function toggleAi() {
    if (win?.visible) hideAi()
    else showAi()
}

export const initAi = () => registerWindow({ showAi, toggleAi })

function setCursor(widget: Gtk.Widget, name: string | null) {
    try {
        widget.set_cursor(name ? Gdk.Cursor.new_from_name(name, null) : null)
    } catch {
        // cursor theme without that name
    }
}

function isInteractive(target: Gtk.Widget | null, root: Gtk.Widget): boolean {
    for (let w = target; w && w !== root; w = w.get_parent()) {
        if (
            w instanceof Gtk.Button ||
            w instanceof Gtk.MenuButton ||
            w instanceof Gtk.Entry ||
            w instanceof Gtk.Text ||
            w instanceof Gtk.TextView ||
            w instanceof Gtk.ScrolledWindow
        )
            return true
    }
    return false
}

function AiPanel() {
    const saved = settings.ai.panel.peek()
    const [geom, setGeom] = createState<Geometry>({
        x: saved.x ?? -1,
        y: saved.y ?? -1,
        width: Math.max(MIN_W, saved.width ?? 460),
        height: Math.max(MIN_H, saved.height ?? 640),
        docked: !!saved.docked,
    })
    const docked = geom((g) => g.docked)
    const webActive = createComputed(() => visible() && settings.ai.tab() === "web")

    let panel!: Gtk.Widget
    let winW = 0
    let winH = 0
    let dragging = false
    let regionIdle: number | null = null
    let regionTicks = 0
    let tickId: number | null = null

    const persist = () => settings.ai.panel.set({ ...geom.peek() })

    const outerW = (g: Geometry) => g.width + GAP * 2
    const outerH = (g: Geometry) => g.height + GAP * 2

    // ------------------------------------------------ input region

    const setFullInputRegion = () => {
        const surface = win?.get_surface()
        if (!surface || winW <= 0 || winH <= 0) return
        const region = new Cairo.Region()
        region.unionRectangle({ x: 0, y: 0, width: winW, height: winH })
        surface.set_input_region(region)
        // the region is only sent along with a rendered frame
        win!.queue_draw()
    }

    const updateInputRegion = () => {
        if (!win || !panel || dragging) return
        const surface = win.get_surface()
        if (!surface) return
        const [ok, rect] = panel.compute_bounds(win)
        if (!ok) return
        const x = Math.max(0, Math.floor(rect.get_x()) - 2)
        const y = Math.max(0, Math.floor(rect.get_y()) - 2)
        const w = Math.ceil(rect.get_width()) + 4
        const h = Math.ceil(rect.get_height()) + 4
        if (w <= 4 || h <= 4) return
        const region = new Cairo.Region()
        region.unionRectangle({ x, y, width: w, height: h })
        surface.set_input_region(region)
        // the region is only sent along with a rendered frame
        win!.queue_draw()
    }

    /**
     * Refreshes the region after a geometry change. Layout lands on the next frame,
     * so besides an idle we sample a few frames and then stop: no per-frame work at rest.
     */
    const queueRegion = () => {
        if (!panel) return
        if (regionIdle === null) {
            regionIdle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                regionIdle = null
                updateInputRegion()
                return GLib.SOURCE_REMOVE
            })
        }
        regionTicks = 3
        if (tickId === null) {
            tickId = panel.add_tick_callback(() => {
                updateInputRegion()
                if (--regionTicks > 0) return GLib.SOURCE_CONTINUE
                tickId = null
                return GLib.SOURCE_REMOVE
            })
        }
    }

    // ------------------------------------------------ geometry

    const fitToWindow = () => {
        if (winW <= 0 || winH <= 0) return
        const g = { ...geom.peek() }
        const maxW = Math.max(MIN_W, winW - GAP * 2)
        const maxH = Math.max(MIN_H, winH - GAP * 2)
        g.width = clamp(g.width, MIN_W, maxW)
        g.height = clamp(g.height, MIN_H, maxH)
        let changed = false
        if (g.x < 0 || g.y < 0) {
            g.x = Math.round((winW - outerW(g)) / 2)
            g.y = Math.round((winH - outerH(g)) / 2)
            changed = true
        }
        g.x = clamp(g.x, 0, Math.max(0, winW - outerW(g)))
        g.y = clamp(g.y, 0, Math.max(0, winH - outerH(g)))
        setGeom(g)
        if (changed) persist()
        queueRegion()
    }

    const toggleDock = () => {
        setGeom({ ...geom.peek(), docked: !geom.peek().docked })
        persist()
        fitToWindow()
    }

    /** Pointer position in window coordinates for a gesture on `widget` (which may be moving). */
    const pointerInWindow = (widget: Gtk.Widget, lx: number, ly: number): [number, number] | null => {
        if (!win) return null
        const [ok, wx, wy] = widget.translate_coordinates(win, lx, ly)
        return ok ? [wx, wy] : null
    }

    const attachMove = (widget: Gtk.Widget) => {
        const drag = new Gtk.GestureDrag()
        let sx = 0
        let sy = 0
        let start: [number, number] = [0, 0]
        let startGeom = geom.peek()

        drag.connect("drag-begin", (_g, x, y) => {
            if (geom.peek().docked || isInteractive(widget.pick(x, y, Gtk.PickFlags.DEFAULT), widget)) {
                drag.set_state(Gtk.EventSequenceState.DENIED)
                return
            }
            const p = pointerInWindow(widget, x, y)
            if (!p) return
            sx = x
            sy = y
            start = p
            startGeom = { ...geom.peek() }
            dragging = true
            setCursor(widget, "grabbing")
            setFullInputRegion()
        })
        drag.connect("drag-update", (_g, ox, oy) => {
            if (!dragging) return
            const p = pointerInWindow(widget, sx + ox, sy + oy)
            if (!p) return
            const g = geom.peek()
            setGeom({
                ...g,
                x: Math.round(clamp(startGeom.x + p[0] - start[0], 0, Math.max(0, winW - outerW(g)))),
                y: Math.round(clamp(startGeom.y + p[1] - start[1], 0, Math.max(0, winH - outerH(g)))),
            })
        })
        const end = () => {
            if (!dragging) return
            dragging = false
            setCursor(widget, null)
            persist()
            queueRegion()
        }
        drag.connect("drag-end", end)
        drag.connect("cancel", end)
        widget.add_controller(drag)
    }

    const attachResize = (widget: Gtk.Widget, edge: Edge) => {
        const drag = new Gtk.GestureDrag()
        let sx = 0
        let sy = 0
        let start: [number, number] = [0, 0]
        let s = geom.peek()
        let active = false

        drag.connect("drag-begin", (_g, x, y) => {
            const p = pointerInWindow(widget, x, y)
            if (!p) return
            sx = x
            sy = y
            start = p
            s = { ...geom.peek() }
            active = dragging = true
            setFullInputRegion()
        })
        drag.connect("drag-update", (_g, ox, oy) => {
            if (!active) return
            const p = pointerInWindow(widget, sx + ox, sy + oy)
            if (!p) return
            const dx = p[0] - start[0]
            const dy = p[1] - start[1]
            const g = { ...s }
            const x0 = s.docked ? 0 : s.x
            if (edge.includes("e")) g.width = clamp(s.width + dx, MIN_W, Math.max(MIN_W, winW - x0 - GAP * 2))
            if (edge.includes("w")) {
                g.width = clamp(s.width - dx, MIN_W, Math.max(MIN_W, s.width + s.x))
                g.x = s.x + (s.width - g.width)
            }
            if (edge.includes("s")) g.height = clamp(s.height + dy, MIN_H, Math.max(MIN_H, winH - s.y - GAP * 2))
            if (edge.includes("n")) {
                g.height = clamp(s.height - dy, MIN_H, Math.max(MIN_H, s.height + s.y))
                g.y = s.y + (s.height - g.height)
            }
            g.width = Math.round(g.width)
            g.height = Math.round(g.height)
            g.x = Math.round(g.x)
            g.y = Math.round(g.y)
            setGeom({ ...g, docked: geom.peek().docked })
        })
        const end = () => {
            if (!active) return
            active = dragging = false
            persist()
            queueRegion()
        }
        drag.connect("drag-end", end)
        drag.connect("cancel", end)
        widget.add_controller(drag)

        const motion = new Gtk.EventControllerMotion()
        motion.connect("enter", () => setCursor(widget, `${edge}-resize`))
        motion.connect("leave", () => {
            if (!active) setCursor(widget, null)
        })
        widget.add_controller(motion)
    }

    const Handle = ({ edge }: { edge: Edge }) => {
        const h = edge.includes("w") ? Gtk.Align.START : edge.includes("e") ? Gtk.Align.END : Gtk.Align.FILL
        const v = edge.includes("n") ? Gtk.Align.START : edge.includes("s") ? Gtk.Align.END : Gtk.Align.FILL
        return (
            <box
                $type="overlay"
                class="ai-resize-handle"
                halign={h}
                valign={v}
                widthRequest={h === Gtk.Align.FILL ? -1 : HANDLE}
                heightRequest={v === Gtk.Align.FILL ? -1 : HANDLE}
                visible={edge === "e" ? true : docked((d) => !d)}
                $={(self) => attachResize(self, edge)}
            />
        )
    }

    // ------------------------------------------------ window

    const setup = (self: Astal.Window) => {
        win = self
        const keys = new Gtk.EventControllerKey()
        keys.connect("key-pressed", (_c, keyval) => {
            if (keyval !== Gdk.KEY_Escape) return false
            hideAi()
            return true
        })
        self.add_controller(keys)

        self.connect("notify::visible", () => {
            setVisible(self.visible)
            if (!self.visible) return
            queueRegion()
            GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                if (settings.ai.tab.peek() === "chat" && chatView.peek() === "chat") focusChatInput()
                return GLib.SOURCE_REMOVE
            })
        })
        self.connect("map", queueRegion)
    }

    const TabButton = ({ id, icon, label }: { id: "chat" | "web"; icon: string; label: string }) => (
        <button
            class={settings.ai.tab.get((t) => `segment ${t === id ? "active" : ""}`)}
            onClicked={() => {
                settings.ai.tab.set(id)
                if (id === "chat") GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => (focusChatInput(), GLib.SOURCE_REMOVE))
            }}
        >
            <box spacing={6} halign={Gtk.Align.CENTER}>
                <Icon name={icon} size={16} />
                <label label={label} />
            </box>
        </button>
    )

    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor

    return (
        <window
            name="ai"
            namespace="ags-ai"
            class="ai-window"
            visible={false}
            application={app}
            layer={Astal.Layer.OVERLAY}
            exclusivity={Astal.Exclusivity.NORMAL}
            keymode={Astal.Keymode.ON_DEMAND}
            anchor={TOP | BOTTOM | LEFT | RIGHT}
            $={setup}
        >
            <overlay>
                <drawingarea
                    hexpand
                    vexpand
                    canTarget={false}
                    onResize={(_self, w, h) => {
                        winW = w
                        winH = h
                        // changing margins mid-allocation would re-queue layout; do it after
                        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                            fitToWindow()
                            return GLib.SOURCE_REMOVE
                        })
                    }}
                />
                <overlay
                    $type="overlay"
                    class="ai-panel-wrap"
                    halign={Gtk.Align.START}
                    valign={docked((d) => (d ? Gtk.Align.FILL : Gtk.Align.START))}
                    marginStart={geom((g) => (g.docked ? 0 : Math.max(0, g.x)))}
                    marginTop={geom((g) => (g.docked ? 0 : Math.max(0, g.y)))}
                    widthRequest={geom((g) => outerW(g))}
                    heightRequest={geom((g) => (g.docked ? -1 : outerH(g)))}
                    visible={geom((g) => g.docked || (g.x >= 0 && g.y >= 0))}
                    $={(self) => (panel = self)}
                >
                    {/* The size only comes from widthRequest and heightRequest above: an overlay on this
                        empty area can't stretch it, whatever long text it shows. */}
                    <drawingarea canTarget={false} hexpand vexpand onResize={queueRegion} />
                    <box
                        $type="overlay"
                        class={docked((d) => `ai-panel ${d ? "docked" : "floating"}`)}
                        orientation={Gtk.Orientation.VERTICAL}
                        hexpand
                        vexpand
                    >
                        <centerbox class="ai-header" $={(self) => attachMove(self)}>
                            <box $type="start" class="ai-title" spacing={8}>
                                <Icon name="smart_toy" size={20} class="ai-title-icon" />
                                <label label="Assistant" />
                            </box>
                            <box $type="center" class="segmented ai-tabs">
                                <TabButton id="chat" icon="chat" label="Chat" />
                                <TabButton id="web" icon="public" label="Web" />
                            </box>
                            <box $type="end" spacing={2}>
                                <button
                                    class={chatView((v) => `icon-button small ${v === "history" ? "active" : ""}`)}
                                    tooltipText="Your chats"
                                    visible={settings.ai.tab.get((t) => t === "chat")}
                                    onClicked={() => setChatView(chatView.peek() === "history" ? "chat" : "history")}
                                >
                                    <Icon name="history" size={18} />
                                </button>
                                <button
                                    class={chatView((v) => `icon-button small ${v === "settings" ? "active" : ""}`)}
                                    tooltipText="Chat settings"
                                    visible={settings.ai.tab.get((t) => t === "chat")}
                                    onClicked={() => setChatView(chatView.peek() === "settings" ? "chat" : "settings")}
                                >
                                    <Icon name="settings" size={18} />
                                </button>
                                <button
                                    class={docked((d) => `icon-button small ${d ? "active" : ""}`)}
                                    tooltipText={docked((d) => (d ? "Undock (float)" : "Dock to the left"))}
                                    onClicked={toggleDock}
                                >
                                    <Icon name="dock_to_left" size={18} fill={docked} />
                                </button>
                                <button class="icon-button small" tooltipText="Close (Esc)" onClicked={hideAi}>
                                    <Icon name="close" size={18} />
                                </button>
                            </box>
                        </centerbox>
                        <stack
                            class="ai-body"
                            vexpand
                            hexpand
                            transitionType={Gtk.StackTransitionType.CROSSFADE}
                            transitionDuration={animated(150)}
                            visibleChildName={settings.ai.tab.get}
                            $={(self) => (self.visibleChildName = settings.ai.tab.get.peek())}
                        >
                            <box $type="named" name="chat" vexpand hexpand>
                                <NativeChat />
                            </box>
                            <box $type="named" name="web" vexpand hexpand>
                                <WebChat active={webActive} />
                            </box>
                        </stack>
                    </box>

                    <Handle edge="n" />
                    <Handle edge="s" />
                    <Handle edge="w" />
                    <Handle edge="e" />
                    <Handle edge="nw" />
                    <Handle edge="ne" />
                    <Handle edge="sw" />
                    <Handle edge="se" />
                </overlay>
            </overlay>
        </window>
    )
}
