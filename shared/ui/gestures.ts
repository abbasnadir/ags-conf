// Mouse gestures that GTK widgets don't have as a property.
import { Gtk } from "ags/gtk4"

/** Calls `fn` for every step of the mouse wheel, with a positive number for down. */
export function onScroll(widget: Gtk.Widget, fn: (dy: number) => void) {
    const scroll = new Gtk.EventControllerScroll({
        flags: Gtk.EventControllerScrollFlags.VERTICAL | Gtk.EventControllerScrollFlags.DISCRETE,
    })
    scroll.connect("scroll", (_, __, dy) => {
        fn(dy)
        return true
    })
    widget.add_controller(scroll)
}

export function onMiddleClick(widget: Gtk.Widget, fn: () => void) {
    const g = new Gtk.GestureClick({ button: 2 })
    g.connect("released", fn)
    widget.add_controller(g)
}
