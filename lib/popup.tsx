import app from "ags/gtk4/app"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import { Accessor, With, createState, onCleanup, Setter } from "gnim"
import GLib from "gi://GLib"
import Cairo from "cairo"
import { focusedMonitorName } from "./hypr"

export type PopupLayout =
    | "top-left"
    | "top-center"
    | "top-right"
    | "left"
    | "right"
    | "center"
    | "bottom-center"
    | "fill"

/** Lets clicks through to the windows below. */
export function clickThrough(win: Gtk.Window) {
    const apply = () => win.get_surface()?.set_input_region(new Cairo.Region())
    win.connect("realize", apply)
    win.connect("map", apply)
    apply()
}

interface Entry {
    win: Astal.Window
    setRevealed: Setter<boolean>
    open: Accessor<boolean>
    setOpen: Setter<boolean>
    duration: number
    exclusive: boolean
    hideId: number | null
    /** what it was opened with */
    arg?: string
    onOpen?: (arg?: string) => void
    onClose?: () => void
}

const registry = new Map<string, Entry>()
const openStates = new Map<string, [Accessor<boolean>, Setter<boolean>]>()

function stateFor(name: string) {
    let s = openStates.get(name)
    if (!s) {
        s = createState(false)
        openStates.set(name, s)
    }
    return s
}

/** Reactive "is this popup open" flag, handy for highlighting bar buttons. */
export function popupOpen(name: string): Accessor<boolean> {
    return stateFor(name)[0]
}

/** Runs `fn` when the popup opens and every few seconds until it closes. Returns a function to stop it. */
export function whileOpen(name: string, seconds: number, fn: () => void) {
    const open = popupOpen(name)
    let id: number | null = null
    const stop = () => {
        if (id !== null) GLib.source_remove(id)
        id = null
    }
    const sync = () => {
        stop()
        if (!open.peek()) return
        fn()
        id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => (fn(), GLib.SOURCE_CONTINUE))
    }
    const unsubscribe = open.subscribe(sync)
    sync()
    return () => {
        unsubscribe()
        stop()
    }
}

/** Builds its content when `when` first turns true, and keeps it from then on. */
export function Lazy({ when, children }: { when: Accessor<boolean>; children: () => JSX.Element }) {
    const [built, setBuilt] = createState(when.peek())
    onCleanup(when.subscribe(() => when.peek() && setBuilt(true)))
    return (
        <box>
            <With value={built}>{(b) => b && children()}</With>
        </box>
    )
}

export function gdkMonitorFor(connector: string): Gdk.Monitor | undefined {
    return app.get_monitors().find((m) => m.get_connector() === connector)
}

export function focusedGdkMonitor() {
    return gdkMonitorFor(focusedMonitorName()) ?? app.get_monitors()[0]
}

export function openPopup(name: string, arg?: string) {
    const p = registry.get(name)
    if (!p) return console.warn(`popup "${name}" is not registered`)

    const mon = focusedGdkMonitor()
    if (!mon) return
    if (!p.win.visible) p.win.gdkmonitor = mon

    if (p.exclusive) {
        for (const [other, entry] of registry) {
            if (other !== name && entry.exclusive && entry.open.peek()) closePopup(other)
        }
    }

    if (p.hideId !== null) {
        GLib.source_remove(p.hideId)
        p.hideId = null
    }

    p.arg = arg
    p.setOpen(true)
    p.win.visible = true
    p.onOpen?.(arg)
    GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
        if (p.open.peek()) p.setRevealed(true)
        return GLib.SOURCE_REMOVE
    })
}

export function closePopup(name: string) {
    const p = registry.get(name)
    if (!p || !p.open.peek()) return
    p.setOpen(false)
    p.setRevealed(false)
    p.onClose?.()
    if (p.hideId !== null) GLib.source_remove(p.hideId)
    p.hideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, p.duration + 20, () => {
        p.hideId = null
        p.win.visible = false
        return GLib.SOURCE_REMOVE
    })
}

/** Closes an open popup, unless `arg` asks for another part of it. */
export function togglePopup(name: string, arg?: string) {
    const p = registry.get(name)
    if (!p) return
    if (p.open.peek() && (!arg || arg === p.arg)) closePopup(name)
    else openPopup(name, arg)
}

export function closeAllPopups() {
    for (const name of registry.keys()) closePopup(name)
}

export function isPopup(name: string) {
    return registry.has(name)
}

const LAYOUT: Record<PopupLayout, { h: Gtk.Align; v: Gtk.Align; t: Gtk.RevealerTransitionType }> = {
    "top-left": { h: Gtk.Align.START, v: Gtk.Align.START, t: Gtk.RevealerTransitionType.SLIDE_DOWN },
    "top-center": { h: Gtk.Align.CENTER, v: Gtk.Align.START, t: Gtk.RevealerTransitionType.SLIDE_DOWN },
    "top-right": { h: Gtk.Align.END, v: Gtk.Align.START, t: Gtk.RevealerTransitionType.SLIDE_DOWN },
    "left": { h: Gtk.Align.START, v: Gtk.Align.FILL, t: Gtk.RevealerTransitionType.SLIDE_RIGHT },
    "right": { h: Gtk.Align.END, v: Gtk.Align.FILL, t: Gtk.RevealerTransitionType.SLIDE_LEFT },
    "center": { h: Gtk.Align.CENTER, v: Gtk.Align.CENTER, t: Gtk.RevealerTransitionType.CROSSFADE },
    "bottom-center": { h: Gtk.Align.CENTER, v: Gtk.Align.END, t: Gtk.RevealerTransitionType.SLIDE_UP },
    "fill": { h: Gtk.Align.FILL, v: Gtk.Align.FILL, t: Gtk.RevealerTransitionType.CROSSFADE },
}

type PopupProps = {
    name: string
    layout?: PopupLayout | Accessor<PopupLayout>
    transition?: Gtk.RevealerTransitionType
    duration?: number
    keymode?: Astal.Keymode
    /** Dim the screen behind the popup. */
    dim?: boolean
    /** Close other exclusive popups when this one opens. */
    exclusive?: boolean
    /** Cover the bar too (exclusive zones ignored). */
    coverBar?: boolean
    class?: string
    onOpen?: (arg?: string) => void
    onClose?: () => void
    onKey?: (keyval: number, state: Gdk.ModifierType) => boolean
    /** A function is only called when the popup opens for the first time. */
    children?: JSX.Element | JSX.Element[] | (() => JSX.Element)
}

export function Popup({
    name,
    layout = "top-right",
    transition,
    duration = 220,
    keymode = Astal.Keymode.EXCLUSIVE,
    dim = false,
    exclusive = true,
    coverBar = false,
    class: cls = "",
    onOpen,
    onClose,
    onKey,
    children,
}: PopupProps) {
    const [revealed, setRevealed] = createState(false)
    const [open, setOpen] = stateFor(name)
    const place = layout instanceof Accessor ? layout : createState<PopupLayout>(layout)[0]
    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor

    const setup = (win: Astal.Window) => {
        registry.set(name, {
            win,
            setRevealed,
            open,
            setOpen,
            duration,
            exclusive,
            hideId: null,
            onOpen,
            onClose,
        })

        // `ags toggle <name>` flips visibility directly; keep the animation state in sync.
        win.connect("notify::visible", () => {
            if (win.visible && !open.peek()) {
                setOpen(true)
                onOpen?.()
                GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                    setRevealed(true)
                    return GLib.SOURCE_REMOVE
                })
            } else if (!win.visible && open.peek()) {
                setOpen(false)
                setRevealed(false)
                onClose?.()
            }
        })

        const keys = new Gtk.EventControllerKey()
        keys.connect("key-pressed", (_, keyval, _code, state) => {
            if (onKey?.(keyval, state)) return true
            if (keyval === Gdk.KEY_Escape) {
                closePopup(name)
                return true
            }
            return false
        })
        win.add_controller(keys)
    }

    return (
        <window
            name={name}
            namespace={`ags-popup-${name}`}
            visible={false}
            application={app}
            layer={Astal.Layer.OVERLAY}
            exclusivity={coverBar ? Astal.Exclusivity.IGNORE : Astal.Exclusivity.NORMAL}
            keymode={keymode}
            anchor={TOP | BOTTOM | LEFT | RIGHT}
            class={`popup-window ${dim ? "dim-screen" : ""} ${cls}`}
            $={setup}
        >
            <overlay>
                <box
                    class="popup-backdrop"
                    hexpand
                    vexpand
                    $={(self) => {
                        const click = new Gtk.GestureClick({ button: 0 })
                        click.connect("released", () => closePopup(name))
                        self.add_controller(click)
                    }}
                />
                <revealer
                    $type="overlay"
                    halign={place((l) => LAYOUT[l].h)}
                    valign={place((l) => LAYOUT[l].v)}
                    transitionType={transition ?? place((l) => LAYOUT[l].t)}
                    transitionDuration={duration}
                    revealChild={revealed}
                >
                    <box class={place((l) => `popup-surface popup-${l}`)}>
                        {typeof children === "function" ? <Lazy when={open}>{children}</Lazy> : children}
                    </box>
                </revealer>
            </overlay>
        </window>
    )
}
