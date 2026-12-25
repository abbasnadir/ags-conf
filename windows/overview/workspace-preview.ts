// Live preview of one workspace, with windows that can be dragged to another one.
import { Gtk, Gdk } from "ags/gtk4"
import GObject from "gi://GObject"
import { appIcon, gicon } from "../../shared/lib/app-icons"
import { dsp, HClient, HMonitor, HState } from "../../shared/lib/hyprland"

type PreviewTarget =
    | { kind: "normal"; id: number; label: string }
    | { kind: "special"; name: string; label: string; icon: string }

export interface Preview {
    widget: Gtk.Widget
    update(s: HState): void
}

/** Usable (logical) area of a monitor, i.e. without the bar's reserved space. */
export function monitorArea(mon: HMonitor | undefined) {
    if (!mon) return { x: 0, y: 0, w: 1920, h: 1080 }
    const rotated = mon.transform % 2 === 1
    const scale = mon.scale || 1
    const pw = (rotated ? mon.height : mon.width) / scale
    const ph = (rotated ? mon.width : mon.height) / scale
    const [rl, rt, rr, rb] = mon.reserved ?? [0, 0, 0, 0]
    return { x: mon.x + rl, y: mon.y + rt, w: Math.max(1, pw - rl - rr), h: Math.max(1, ph - rt - rb) }
}

interface Win {
    box: Gtk.Box
    img: Gtk.Image
    label: Gtk.Label
    address: string
}

function stringValue(text: string) {
    const v = new GObject.Value()
    v.init(GObject.TYPE_STRING)
    v.set_string(text)
    return v
}

/**
 * A live, scaled picture of one workspace. Windows are boxes in a Gtk.Fixed, updated
 * in place so Hyprland events only move widgets. Click a window to focus it, middle
 * click to close it, drag it onto another preview to move it there.
 */
export function createPreview(
    target: PreviewTarget,
    width: number,
    height: number,
    onDone: () => void,
): Preview {
    const special = target.kind === "special"
    const full = target.kind === "special" ? `special:${target.name}` : ""
    const wsRef: number | string = target.kind === "special" ? full : target.id
    const match = (c: HClient) =>
        target.kind === "special" ? c.workspace.name === full : c.workspace.id === target.id

    const outer = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 6,
        cssClasses: ["overview-workspace", special ? "special" : "normal"],
    })

    const header = new Gtk.Box({ spacing: 6, cssClasses: ["overview-workspace-header"] })
    if (target.kind === "special") {
        header.append(new Gtk.Label({ label: target.icon, cssClasses: ["icon", "overview-workspace-icon"] }))
    }
    header.append(
        new Gtk.Label({
            label: target.label,
            xalign: 0,
            hexpand: true,
            cssClasses: ["overview-workspace-title"],
        }),
    )
    const count = new Gtk.Label({ cssClasses: ["overview-workspace-count"] })
    header.append(count)

    const canvas = new Gtk.Box({ cssClasses: ["overview-workspace-canvas"], overflow: Gtk.Overflow.HIDDEN })
    const fixed = new Gtk.Fixed({ widthRequest: width, heightRequest: height, overflow: Gtk.Overflow.HIDDEN })
    const empty = new Gtk.Label({
        label: target.kind === "special" ? target.icon : String(target.id),
        cssClasses: target.kind === "special" ? ["icon", "overview-workspace-empty"] : ["overview-workspace-empty"],
        widthRequest: width,
        heightRequest: height,
        canTarget: false,
    })
    fixed.put(empty, 0, 0)
    canvas.append(fixed)

    outer.append(header)
    outer.append(canvas)

    const windows = new Map<string, Win>()
    let orderKey = ""
    const byWidget = new Map<Gtk.Widget, string>()

    // One click gesture for the whole preview; pick() tells whether a window was hit.
    const click = new Gtk.GestureClick({ button: 0 })
    click.connect("released", (gesture, _n, x, y) => {
        const button = gesture.get_current_button()
        let w: Gtk.Widget | null = outer.pick(x, y, Gtk.PickFlags.DEFAULT)
        let address: string | undefined
        while (w && w !== outer) {
            address = byWidget.get(w)
            if (address) break
            w = w.get_parent()
        }

        if (button === Gdk.BUTTON_MIDDLE) {
            if (address) dsp.closeWindow(address)
            return
        }
        if (button !== Gdk.BUTTON_PRIMARY) return

        if (address) {
            dsp.focusWindow(address)
        } else if (target.kind === "special") {
            dsp.toggleSpecial(target.name)
        } else {
            dsp.focusWorkspace(target.id)
        }
        onDone()
    })
    outer.add_controller(click)

    const drop = new Gtk.DropTarget({ actions: Gdk.DragAction.MOVE })
    drop.set_gtypes([GObject.TYPE_STRING])
    drop.connect("drop", (_t, value) => {
        if (typeof value !== "string" || !value) return false
        if (!windows.has(value)) dsp.moveWindow(value, wsRef)
        return true
    })
    outer.add_controller(drop)

    function createWin(address: string): Win {
        const img = new Gtk.Image({ halign: Gtk.Align.CENTER })
        const label = new Gtk.Label({
            cssClasses: ["overview-window-title"],
            ellipsize: 3, // END
            justify: Gtk.Justification.CENTER,
            halign: Gtk.Align.CENTER,
        })
        const inner = new Gtk.Box({
            orientation: Gtk.Orientation.VERTICAL,
            spacing: 4,
            hexpand: true,
            vexpand: true,
            halign: Gtk.Align.CENTER,
            valign: Gtk.Align.CENTER,
        })
        inner.append(img)
        inner.append(label)
        const box = new Gtk.Box({ cssClasses: ["overview-window"] })
        box.append(inner)

        const win: Win = { box, img, label, address }

        const drag = new Gtk.DragSource({ actions: Gdk.DragAction.MOVE })
        drag.connect("prepare", () => Gdk.ContentProvider.new_for_value(stringValue(win.address)))
        drag.connect("drag-begin", (src, _drag) => {
            src.set_icon(new Gtk.WidgetPaintable({ widget: box }), box.get_width() / 2, box.get_height() / 2)
            box.add_css_class("dragging")
        })
        drag.connect("drag-end", () => box.remove_css_class("dragging"))
        box.add_controller(drag)

        fixed.put(box, 0, 0)
        byWidget.set(box, address)
        return win
    }

    function update(s: HState) {
        const ws = s.workspaces.find((w) => (special ? w.name === full : w.id === wsRef))
        const mon =
            (ws && s.monitors.find((m) => m.name === ws.monitor)) ??
            s.monitors.find((m) => m.focused) ??
            s.monitors[0]
        const area = monitorArea(mon)
        const sx = width / area.w
        const sy = height / area.h

        const clients = s.clients.filter(match)
        // floating windows on top
        clients.sort((a, b) => Number(a.floating) - Number(b.floating))
        const key = clients.map((c) => c.address).join()
        const reorder = key !== orderKey
        orderKey = key
        const seen = new Set<string>()

        for (const c of clients) {
            seen.add(c.address)
            let win = windows.get(c.address)
            if (!win) {
                win = createWin(c.address)
                windows.set(c.address, win)
            }
            const x = Math.min(width - 8, Math.max(0, (c.at[0] - area.x) * sx))
            const y = Math.min(height - 8, Math.max(0, (c.at[1] - area.y) * sy))
            const w = Math.max(8, Math.min(width - x, c.size[0] * sx))
            const h = Math.max(8, Math.min(height - y, c.size[1] * sy))

            const iconSize = Math.round(Math.max(12, Math.min(40, Math.min(w, h) / 2.6)))
            win.box.set_size_request(Math.round(w), Math.round(h))
            win.img.gicon = gicon(appIcon(c.class))
            win.img.pixelSize = iconSize
            win.img.visible = w >= iconSize + 4 && h >= iconSize + 4
            win.label.label = c.title || c.class
            win.label.maxWidthChars = Math.max(1, Math.floor((w - 12) / 7))
            win.label.visible = w >= 80 && h >= iconSize + 34
            win.box.tooltipText = c.title
            win.box.cssClasses = [
                "overview-window",
                c.address === s.activeAddress ? "focused" : "",
                c.floating ? "floating" : "",
            ].filter(Boolean)
            if (reorder) win.box.insert_before(fixed, null)
            fixed.move(win.box, Math.round(x), Math.round(y))
        }

        for (const [addr, win] of windows) {
            if (!seen.has(addr)) {
                fixed.remove(win.box)
                byWidget.delete(win.box)
                windows.delete(addr)
            }
        }

        empty.visible = clients.length === 0
        count.label = `${clients.length}`
        count.visible = clients.length > 0

        const active = special
            ? s.monitors.some((m) => m.specialWorkspace?.name === full)
            : s.monitors.some((m) => m.activeWorkspace?.id === wsRef)
        const focusedMon = s.monitors.find((m) => m.focused)
        const current = special
            ? focusedMon?.specialWorkspace?.name === full
            : focusedMon?.activeWorkspace?.id === wsRef
        outer.cssClasses = [
            "overview-workspace",
            special ? "special" : "normal",
            active ? "active" : "",
            current ? "current" : "",
            clients.length ? "occupied" : "empty",
        ].filter(Boolean)
    }

    return { widget: outer, update }
}
