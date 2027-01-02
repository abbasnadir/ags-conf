// Uses every control that can be seen in a window, the same way as a click or a key would.
import { Gdk, Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import { allowed } from "../shared/lib/files/allowed"
import { savedCommands } from "../shared/settings/commands"
import { settings } from "../shared/settings/options"
import { options } from "../shared/settings/store"
import { mayLog, ok, sleep, until, widgets } from "./lib"

/** Those that GTK adds itself have a name. */
export const ownControllers = (w: Gtk.Widget) => {
    const list = w.observe_controllers()
    return Array.from({ length: list.get_n_items() }, (_, i) => list.get_item(i) as Gtk.EventController).filter((c) => !c.get_name())
}
const BUILT_IN = [Gtk.Text, Gtk.TextView, Gtk.ScrolledWindow, Gtk.Range, Gtk.Entry, Gtk.Popover, Gtk.Viewport, Gtk.ListView, Gtk.Window, Gtk.Label, Gtk.DropDown, Gtk.Switch]

/** What the mouse does over a widget: in, around, all buttons, the wheel, and out again */
export function pokeMouse(w: Gtk.Widget) {
    if (BUILT_IN.some((type) => w instanceof type)) return 0
    const controllers = ownControllers(w)
    for (const c of controllers) {
        if (c instanceof Gtk.EventControllerMotion) for (const [name, ...args] of [["enter", 2, 2], ["motion", 5, 5], ["leave"]] as const) c.emit(name as "enter", ...(args as [number, number]))
        else if (c instanceof Gtk.EventControllerScroll) for (const by of [1, -1]) c.emit("scroll", 0, by)
        // The one that a button has by itself would be a real click.
        else if (c instanceof Gtk.GestureClick && !(w instanceof Gtk.Button && c.button === 1)) for (const name of ["pressed", "released"] as const) c.emit(name, 1, 3, 3)
        else if (c instanceof Gtk.EventControllerFocus) for (const name of ["enter", "leave"] as const) c.emit(name)
    }
    return controllers.length
}

/** A click with this button: 1 = left, 2 = middle, 3 = right */
export function click(w: Gtk.Widget, button: number, x = 3, y = 3) {
    for (const c of ownControllers(w)) {
        if (!(c instanceof Gtk.GestureClick)) continue
        Object.assign(c, { get_current_button: () => button })
        for (const name of ["pressed", "released"] as const) c.emit(name, 1, x, y)
    }
}

/** What a key does in a window */
export function pressKey(w: Gtk.Widget, keyval: number, state = 0 as Gdk.ModifierType) {
    for (const c of ownControllers(w)) if (c instanceof Gtk.EventControllerKey && c.emit("key-pressed", keyval, 0, state)) return true
    return false
}

const isControl = (w: Gtk.Widget) =>
    w instanceof Gtk.Button || w instanceof Gtk.Switch || (w instanceof Gtk.Range && !(w.get_parent() instanceof Gtk.Scrollbar)) || w instanceof Gtk.Entry || w instanceof Gtk.TextView || w instanceof Gtk.PasswordEntry || w instanceof Gtk.MenuButton

/** The title of the row that it's in */
function rowOf(w: Gtk.Widget) {
    for (let at: Gtk.Widget | null = w; at; at = at.get_parent()) {
        if (!at.has_css_class("settings-row") && !at.has_css_class("settings-section")) continue
        const title = [...widgets(at)].find((l): l is Gtk.Label => l instanceof Gtk.Label && /settings-(title|section-title)/.test(l.cssClasses.join(" ")))
        if (title) return title.label
    }
    return ""
}

export function nameOf(w: Gtk.Widget) {
    const text = [...widgets(w)].flatMap((l) => (l instanceof Gtk.Label && l.get_mapped() ? [l.label] : [])).join(" ")
    const kind = w instanceof Gtk.Switch ? "switch" : w instanceof Gtk.Range ? "slider" : w instanceof Gtk.Entry || w instanceof Gtk.TextView ? "field" : "button"
    return `${kind} ${rowOf(w)} / ${w.tooltipText || (kind === "button" ? text : "")}`.slice(0, 120)
}

/** All that is saved, to see whether a control changes anything */
export const saved = () => JSON.stringify([[...options].map(([key, o]) => [key, o.peek()]), savedCommands.peek(), allowed.peek(), settings.css.own.peek()])

function use(w: Gtk.Widget) {
    if (w instanceof Gtk.Switch) w.active = !w.active
    else if (w instanceof Gtk.Range) {
        const { lower, upper, value } = w.get_adjustment()
        w.emit("change-value", Gtk.ScrollType.JUMP, value > (lower + upper) / 2 ? lower + (upper - lower) / 4 : lower + ((upper - lower) * 3) / 4)
    } else if (w instanceof Gtk.Entry) {
        w.text = "12"
        w.emit("icon-press", Gtk.EntryIconPosition.SECONDARY)
        w.emit("activate")
    } else if (w instanceof Gtk.PasswordEntry) w.text = "12"
    else if (w instanceof Gtk.TextView) {
        if (w.editable) w.buffer.text = ".clock { color: red; }"
    } else if (w instanceof Gtk.MenuButton) {
        w.popup()
        w.popdown()
    } else (w as Gtk.Button).emit("clicked")
}

const fileWindows = () => Gtk.Window.list_toplevels().filter((w) => (w as unknown) instanceof Gtk.FileChooserDialog && w.visible) as unknown as Gtk.FileChooserDialog[]

/** Closes all windows to choose a file. */
export const closeFileWindows = () => fileWindows().forEach((w) => w.response(Gtk.ResponseType.CANCEL))

/** Waits for the window to choose a file, and chooses this one. Null = closes it */
export async function pickFile(path: string | null) {
    const dialog = await until(() => fileWindows()[0], "no window to choose a file")
    if (path === null) return dialog.response(Gtk.ResponseType.CANCEL)
    if (dialog.action === Gtk.FileChooserAction.SAVE) {
        dialog.set_current_folder(Gio.File.new_for_path(path.replace(/\/[^/]*$/, "")))
        dialog.set_current_name(path.replace(/^.*\//, ""))
    } else dialog.set_file(Gio.File.new_for_path(path))
    // It only answers once it has found the file in the list.
    for (let i = 0; i < 30 && dialog.visible; i++) {
        await sleep(100)
        dialog.response(Gtk.ResponseType.ACCEPT)
    }
    ok(!dialog.visible, `${path} can't be chosen`)
}

type Crawl = {
    /** Where to look for controls. Asked again after each, because most screens change then. */
    root: () => Gtk.Widget | null
    skip?: (name: string, w: Gtk.Widget) => boolean
    /** After each control */
    after?: (name: string) => void | Promise<void>
    most?: number
}

/** Uses all controls one after the other, also those that only appear then. Returns the switches and sliders that changed nothing. */
export async function crawl({ root, skip = () => false, after = () => {}, most = 250 }: Crawl) {
    const done = new Set<string>()
    const poked = new WeakSet<Gtk.Widget>()
    const idle: string[] = []
    let used = 0
    // What is typed into a field for a command
    mayLog("sh(bash -c 12)")
    let waited = 0
    while (used < most) {
        const at = root()
        if (!at) break
        for (const w of widgets(at)) if (w.get_mapped() && !poked.has(w)) poked.add(w), pokeMouse(w)
        const counts = new Map<string, number>()
        const next = [...widgets(at)]
            .filter((w) => isControl(w) && w.get_mapped() && w.is_sensitive())
            .map((w) => {
                const name = nameOf(w)
                counts.set(name, (counts.get(name) ?? 0) + 1)
                return { w, name, key: `${name} #${counts.get(name)}` }
            })
            // Long lists have the same kind of button over and over.
            .find(({ w, name, key }) => !done.has(key) && (counts.get(name) ?? 0) <= 12 && !skip(name, w))
        // A screen that was just opened isn't drawn yet.
        if (!next && waited++ < (used ? 4 : 30)) {
            await sleep(80)
            continue
        }
        if (!next) break
        waited = 0
        done.add(next.key)
        used++
        const before = saved()
        console.log(`    uses ${next.key}`)
        use(next.w)
        await sleep(40)
        closeFileWindows()
        if ((next.w instanceof Gtk.Switch || next.w instanceof Gtk.Range) && saved() === before) idle.push(next.key)
        await after(next.name)
    }
    return { used, idle }
}

/** Drags with the mouse: from a point in the widget, by so many pixels */
export async function drag(w: Gtk.Widget, [x, y]: [number, number], [dx, dy]: [number, number]) {
    for (const c of ownControllers(w)) {
        if (!(c instanceof Gtk.GestureDrag)) continue
        c.emit("drag-begin", x, y)
        // A widget that moves along with the mouse is at another place by then.
        c.emit("drag-update", dx / 2, dy / 2)
        await sleep(60)
        c.emit("drag-update", dx, dy)
        await sleep(60)
        c.emit("drag-end", dx, dy)
    }
    await sleep(60)
}

/** Drags a widget onto another one, such as to sort a list. `y` is where it's dropped in there. */
export async function dragOnto(from: Gtk.Widget, to: Gtk.Widget, y: number, value = "") {
    const source = ownControllers(from).find((c) => c instanceof Gtk.DragSource) as Gtk.DragSource
    const target = ownControllers(to).find((c) => c instanceof Gtk.DropTarget) as Gtk.DropTarget
    source?.emit("prepare", 2, 2)
    source?.emit("drag-begin", null as never)
    target.emit("motion", 2, y)
    target.emit("leave")
    target.emit("motion", 2, y)
    const isTaken = target.emit("drop", value as never, 2, y)
    await sleep(60)
    source?.emit("drag-end", null as never, false)
    return isTaken as unknown as boolean
}
