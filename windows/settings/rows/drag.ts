// Sorting things by dragging them.
import { Gdk, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import GObject from "gi://GObject"

/** What is being dragged. Lists only take their own kind. */
let dragged: { kind: string; id: string } | null = null

function content(text: string) {
    const value = new GObject.Value()
    value.init(GObject.TYPE_STRING)
    value.set_string(text)
    return Gdk.ContentProvider.new_for_value(value)
}

/** Lets a widget be dragged into a `dropList` of the same kind. */
export function draggable(widget: Gtk.Widget, kind: string, id: string) {
    widget.name = id
    // Capture, because buttons keep the mouse to themselves otherwise.
    const drag = new Gtk.DragSource({ actions: Gdk.DragAction.MOVE, propagationPhase: Gtk.PropagationPhase.CAPTURE })
    let grabbed: [number, number] = [0, 0]
    drag.connect("prepare", (_d, x, y) => {
        grabbed = [x, y]
        return content(id)
    })
    drag.connect("drag-begin", () => {
        dragged = { kind, id }
        // A still picture, because the widget itself fades while it is dragged.
        drag.set_icon(new Gtk.WidgetPaintable({ widget }).get_current_image(), grabbed[0], grabbed[1])
        widget.add_css_class("dragging")
    })
    drag.connect("drag-end", () => {
        dragged = null
        widget.remove_css_class("dragging")
    })
    widget.add_controller(drag)
}

function childrenOf(list: Gtk.Widget) {
    const all: Gtk.Widget[] = []
    for (let c = list.get_first_child(); c; c = c.get_next_sibling()) if (c.visible) all.push(c)
    return all
}

/**
 * Takes dragged items of one kind on `area`, and shows where in `list` they would go. `onDrop` gets the item
 * and the one it was dropped in front of, null for the end.
 */
export function dropList(area: Gtk.Widget, list: Gtk.Widget, kind: string, onDrop: (id: string, before: string | null) => void) {
    const target = new Gtk.DropTarget({ actions: Gdk.DragAction.MOVE })
    target.set_gtypes([GObject.TYPE_STRING])
    let marked: Gtk.Widget | null = null

    const unmark = () => {
        marked?.remove_css_class("drop-before")
        marked?.remove_css_class("drop-after")
        marked = null
    }
    const nextTo = (y: number) =>
        childrenOf(list).find((child) => {
            const [ok, bounds] = child.compute_bounds(area)
            return ok && y < bounds.get_y() + bounds.get_height() / 2
        }) ?? null

    target.connect("motion", (_t, _x, y) => {
        unmark()
        if (dragged?.kind !== kind) return 0 as Gdk.DragAction
        const next = nextTo(y)
        marked = next ?? childrenOf(list).at(-1) ?? null
        marked?.add_css_class(next ? "drop-before" : "drop-after")
        return Gdk.DragAction.MOVE
    })
    target.connect("leave", unmark)
    target.connect("drop", (_t, _value, _x, y) => {
        unmark()
        if (dragged?.kind !== kind) return false
        const { id } = dragged
        const before = nextTo(y)?.name ?? null
        // Later, because the dragged widget may go away with this change.
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => (onDrop(id, before), GLib.SOURCE_REMOVE))
        return true
    })
    area.add_controller(target)
}

/** `list` with `id` in front of `before`, or at the end. */
export function moved<T extends string>(list: T[], id: T, before: string | null): T[] {
    if (id === before) return list
    const rest = list.filter((x) => x !== id)
    const at = rest.findIndex((x) => x === before)
    return at < 0 ? [...rest, id] : [...rest.slice(0, at), id, ...rest.slice(at)]
}
