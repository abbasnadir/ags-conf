// List of search results.
import { Gtk } from "ags/gtk4"
import { gicon } from "../../shared/lib/app-icons"
import { Result } from "./result"

const MAX_VISIBLE = 8
const ROW_H = 60

function ResultIcon(r: Result) {
    if (r.icon) {
        return new Gtk.Image({ gicon: gicon(r.icon), pixelSize: 32, cssClasses: ["overview-result-icon"] })
    }
    const box = new Gtk.Box({ cssClasses: ["overview-result-glyph"], valign: Gtk.Align.CENTER, hexpand: false })
    box.append(
        new Gtk.Label({
            label: r.glyph ?? "search",
            cssClasses: ["icon"],
            hexpand: true,
            halign: Gtk.Align.CENTER,
        }),
    )
    return box
}

/** Results list; rows are rebuilt per query, selection is updated in place. */
export function createResults(onActivate: (r: Result) => void) {
    const list = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 2, cssClasses: ["overview-results-list"] })
    const scroll = new Gtk.ScrolledWindow({
        hscrollbarPolicy: Gtk.PolicyType.NEVER,
        vscrollbarPolicy: Gtk.PolicyType.AUTOMATIC,
        propagateNaturalHeight: true,
        maxContentHeight: MAX_VISIBLE * ROW_H,
        cssClasses: ["overview-results"],
    })
    scroll.set_child(list)
    const emptyLabel = new Gtk.Label({ label: "No results", cssClasses: ["overview-no-results", "dim"] })
    const root = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL })
    root.append(scroll)
    root.append(emptyLabel)

    let rows: Gtk.Button[] = []
    let items: Result[] = []
    let selected = 0

    // Rows appearing or scrolling under a resting pointer must not steal the selection.
    let pointer: [number, number] | null = null
    let pointerMoved = false
    const track = new Gtk.EventControllerMotion({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
    track.connect("motion", (_c, x: number, y: number) => {
        pointerMoved = pointer !== null && (pointer[0] !== x || pointer[1] !== y)
        pointer = [x, y]
    })
    scroll.add_controller(track)

    function ensureVisible(row: Gtk.Widget) {
        const adj = scroll.vadjustment
        const [ok, rect] = row.compute_bounds(list)
        if (!ok) return
        const top = rect.get_y()
        const bottom = top + rect.get_height()
        if (top < adj.value) adj.value = top
        else if (bottom > adj.value + adj.pageSize) adj.value = bottom - adj.pageSize
    }

    function select(i: number) {
        if (!rows.length) return
        selected = ((i % rows.length) + rows.length) % rows.length
        rows.forEach((r, idx) => {
            if (idx === selected) r.add_css_class("active")
            else r.remove_css_class("active")
        })
        ensureVisible(rows[selected])
    }

    function set(results: Result[], keepSelection = false) {
        const prev = keepSelection ? selected : 0
        for (const r of rows) list.remove(r)
        items = results
        rows = results.map((r, i) => {
            const content = new Gtk.Box({ spacing: 14 })
            content.append(ResultIcon(r))
            const text = new Gtk.Box({
                orientation: Gtk.Orientation.VERTICAL,
                valign: Gtk.Align.CENTER,
                hexpand: true,
            })
            text.append(
                new Gtk.Label({
                    label: r.title,
                    xalign: 0,
                    ellipsize: 3,
                    maxWidthChars: 60,
                    cssClasses: ["list-title", "overview-result-title"],
                }),
            )
            if (r.subtitle) {
                text.append(
                    new Gtk.Label({
                        label: r.subtitle,
                        xalign: 0,
                        ellipsize: 3,
                        maxWidthChars: 70,
                        cssClasses: ["list-subtitle", "overview-result-subtitle"],
                    }),
                )
            }
            content.append(text)
            if (r.action) {
                content.append(
                    new Gtk.Label({
                        label: r.action,
                        valign: Gtk.Align.CENTER,
                        cssClasses: ["overview-result-action"],
                    }),
                )
            }
            const btn = new Gtk.Button({
                child: content,
                focusable: false,
                focusOnClick: false,
                cssClasses: ["overview-result", "list-item"],
            })
            btn.connect("clicked", () => onActivate(r))
            const motion = new Gtk.EventControllerMotion()
            motion.connect("motion", () => {
                if (pointerMoved && selected !== i) select(i)
            })
            btn.add_controller(motion)
            list.append(btn)
            return btn
        })
        scroll.visible = rows.length > 0
        emptyLabel.visible = rows.length === 0
        scroll.vadjustment.value = 0
        selected = 0
        if (rows.length) select(Math.min(prev, rows.length - 1))
    }

    return {
        widget: root,
        set,
        move: (delta: number) => select(selected + delta),
        activate: () => {
            const r = items[selected]
            if (r) onActivate(r)
        },
        get selectedIndex() {
            return selected
        },
    }
}
