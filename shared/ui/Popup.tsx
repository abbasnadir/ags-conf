// The frame of every popup: position, animation, closing with Esc or a click outside.
import app from "ags/gtk4/app"
import { Gtk, Astal, Gdk } from "ags/gtk4"
import Cairo from "cairo"
import GLib from "gi://GLib"
import { Accessor, createComputed, createState, onCleanup, With } from "gnim"
import { closePopup, registry, stateFor } from "../services/popups"
import { animated } from "../settings/animations"
import { settings } from "../settings/options"

type PopupLayout =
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

const { RevealerTransitionType: Transition } = Gtk
const SWING: Partial<Record<Gtk.RevealerTransitionType, Gtk.RevealerTransitionType>> = {
    [Transition.SLIDE_DOWN]: Transition.SWING_DOWN,
    [Transition.SLIDE_UP]: Transition.SWING_UP,
    [Transition.SLIDE_LEFT]: Transition.SWING_LEFT,
    [Transition.SLIDE_RIGHT]: Transition.SWING_RIGHT,
}

type PopupProps = {
    name: string
    layout?: PopupLayout | Accessor<PopupLayout>
    /** Milliseconds at normal speed */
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
    const length = animated(duration)
    const transition = createComputed(() => {
        const slide = LAYOUT[place()].t
        const style = settings.animations.popups()
        return style === "fade" ? Transition.CROSSFADE : style === "swing" ? (SWING[slide] ?? Transition.SWING_DOWN) : slide
    })
    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor

    const setup = (win: Astal.Window) => {
        registry.set(name, {
            win,
            setRevealed,
            open,
            setOpen,
            duration: length,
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
                    transitionType={transition}
                    transitionDuration={length}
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
