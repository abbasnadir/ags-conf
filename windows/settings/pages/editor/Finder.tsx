// Points at parts of the shell: the one under the mouse gets a line around it, and a card says what it's called and where its
// look comes from. Everything can still be opened with a click. A right click holds a part, to choose one of its names.
import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createComputed, createRoot, createState, With } from "gnim"
import { ellipsize } from "../../../../shared/lib/util"
import { styleName, StyleId } from "../../../../shared/services/look/custom-css"
import { setInspecting } from "../../../../shared/services/look/decor"
import { closePopup, openPopup } from "../../../../shared/services/popups"
import { locked } from "../../../../shared/services/windows"
import { animated } from "../../../../shared/settings/animations"
import { Icon } from "../../../../shared/ui/Icon"
import { byRule, look, Name, partAt, Value } from "./look-at"

type Shown = { names: Name[]; values: Value[]; off: Value[] }
type Found = Shown | "question"

const [found, setFound] = createState<Found | null>(null)
const [held, setHeld] = createState(false)
const [side, setSide] = createState<"left" | "right">("left")

const content = createComputed(() => ({ part: found(), all: held() }))

const MARK = "css-found"
/** Asks something about your safety, where custom CSS is off */
const QUESTIONS = ["question", "other-site"]
/** Lines of CSS before a part is held */
const MOST = 9

let stop: (() => void) | null = null

const COLOR = /^(#[\da-f]{3,8}|(rgba?|alpha|mix)\([^;{}]*\))$/i

function Line({ value: { name, value } }: { value: Value }) {
    return (
        <box spacing={6} marginStart={12}>
            <label class="css-code" label={`${name}: ${ellipsize(value, 200)}`} tooltipText={value} xalign={0} ellipsize={3} />
            {COLOR.test(value) && <box class="css-finder-color" css={`background-color: ${value};`} valign={Gtk.Align.CENTER} />}
        </box>
    )
}

function Rules({ values }: { values: Value[] }) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8}>
            {byRule(values).map((rule) => (
                <box orientation={Gtk.Orientation.VERTICAL}>
                    <box spacing={8}>
                        <label class="css-code css-finder-rule" label={rule.from} tooltipText={rule.from} xalign={0} ellipsize={3} />
                        <label
                            class="hint"
                            visible={rule.inherited || !!rule.style}
                            label={rule.style.startsWith("theme/") ? "your theme" : rule.style ? `your style “${ellipsize(styleName(rule.style as StyleId), 24)}”` : "inherited"}
                        />
                    </box>
                    {rule.values.map((v) => (
                        <Line value={v} />
                    ))}
                </box>
            ))}
        </box>
    )
}

/** What is under the mouse, short enough to read while it moves */
function Short({ names, values, off }: Shown) {
    const [name, ...around] = names
    const rest = values.length + off.length - Math.min(values.length, MOST)
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={10}>
            <box orientation={Gtk.Orientation.VERTICAL}>
                <label class="css-finder-name" label={name.code} xalign={0} ellipsize={3} />
                {name.text && <label label={plain(name.text)} xalign={0} wrap />}
                {around.length > 0 && (
                    <label class="hint" label={`in ${around.slice(0, 5).map((n) => n.code).join("  ›  ")}`} xalign={0} ellipsize={3} />
                )}
            </box>
            <Rules values={values.slice(0, MOST)} />
            {rest > 0 && <label class="hint" label={`Right-click to see ${rest} more.`} xalign={0} />}
        </box>
    )
}

const plain = (text: string) => text.replace(/`/g, "")

/** All of it, with its names to choose from */
function All({ names, values, off, onChoose }: Shown & { onChoose: (code: string) => void }) {
    return (
        <scrolledwindow hscrollbarPolicy={Gtk.PolicyType.NEVER} propagateNaturalHeight maxContentHeight={460}>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                <box orientation={Gtk.Orientation.VERTICAL} class="css-reference">
                    {names.map((n) => (
                        <button class="css-entry" onClicked={() => onChoose(n.code)}>
                            <box orientation={Gtk.Orientation.VERTICAL}>
                                <label class="css-code" label={n.code} xalign={0} ellipsize={3} />
                                {n.text && <label class="hint" label={plain(n.text)} xalign={0} wrap />}
                            </box>
                        </button>
                    ))}
                </box>
                <Rules values={[...values, ...off]} />
            </box>
        </scrolledwindow>
    )
}

function Card({ onChoose, onDone }: { onChoose: (code: string) => void; onDone: () => void }) {
    return (
        <box class="css-finder" orientation={Gtk.Orientation.VERTICAL} spacing={10} widthRequest={380}>
            <box spacing={8}>
                <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                    <label class="card-title" label={held((h) => (h ? "Click a name to use it" : "Inspect CSS"))} xalign={0} />
                    <label
                        class="hint"
                        label="You can click things as usual. Right-click a part to write a style for it."
                        wrap
                        visible={held((h) => !h)}
                        xalign={0}
                    />
                </box>
                <button class="pill-button" visible={held} valign={Gtk.Align.CENTER} onClicked={() => setHeld(false)}>
                    <label label="Keep looking" />
                </button>
                <button class="icon-button small" tooltipText="Done" valign={Gtk.Align.CENTER} onClicked={onDone}>
                    <Icon name="close" size={18} />
                </button>
            </box>
            <With value={content}>
                {({ part, all }: { part: Found | null; all: boolean }) => {
                    if (part === "question") return <label label="You can't change this part, because it asks about your safety." xalign={0} wrap />
                    return part && (all ? <All {...part} onChoose={onChoose} /> : <Short {...part} />)
                }}
            </With>
        </box>
    )
}

/** Calls `onChoose` with the name that was chosen, or `onEnd` when there was none. */
function findOnScreen(onChoose: (code: string) => void, onEnd: () => void) {
    stop?.()
    setFound(null)
    setHeld(false)
    const display = Gdk.Display.get_default()!
    const mark = new Gtk.CssProvider()
    // Fixed colors, because it has to be seen on every theme.
    mark.load_from_string(
        `@keyframes ${MARK} { from { outline-offset: 5px; outline-color: transparent; } }
        .${MARK} { outline: 2px solid #ff3d9a; outline-offset: -2px; animation: ${MARK} ${animated(200).peek()}ms ease-out; }`,
    )
    Gtk.StyleContext.add_provider_for_display(display, mark, Gtk.STYLE_PROVIDER_PRIORITY_USER + 10000)

    let shown: Gtk.Widget | null = null
    let under: Gtk.Widget | null = null
    let card: Gtk.Window
    let pointedAt: Gtk.Widget | null = null
    const watched = new Map<Gtk.Widget, () => void>()

    const show = (widget: Gtk.Widget | null) => {
        if (widget === under) return
        under = widget
        const part = widget && partAt(widget)
        shown?.remove_css_class(MARK)
        shown = part?.widget ?? null
        if (!part) return setFound(null)
        for (let w: Gtk.Widget | null = widget; w; w = w.get_parent()) {
            if (QUESTIONS.some((c) => w!.has_css_class(c))) {
                shown = null
                return setFound("question")
            }
        }
        setFound({ names: part.names, ...look(part.widget) })
        part.widget.add_css_class(MARK)
    }

    const watch = (win: Gtk.Widget) => {
        if (win === card || watched.has(win)) return
        const motion = new Gtk.EventControllerMotion({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
        motion.connect("motion", () => {
            const event = motion.get_current_event()
            const surface = event?.get_surface()
            const native = surface && Gtk.Native.get_for_surface(surface)
            const [ok, x, y] = event?.get_position() ?? [false, 0, 0]
            if (!native || !ok || held.peek()) return
            pointedAt = win
            const [left, top] = native.get_surface_transform()
            const at = (flags: Gtk.PickFlags) => (native as unknown as Gtk.Widget).pick(x - left, y - top, flags)
            // Clicks go through pictures next to a bar, but they have names too.
            const picture = at(Gtk.PickFlags.INSENSITIVE | Gtk.PickFlags.NON_TARGETABLE)
            show(picture?.has_css_class("decor-shape") ? picture : at(Gtk.PickFlags.INSENSITIVE))
            // The card goes out of the way.
            const width = win.get_width()
            const { LEFT, RIGHT } = Astal.WindowAnchor
            const edges = win instanceof Astal.Window ? win.anchor & (LEFT | RIGHT) : 0
            if (edges === LEFT) setSide("right")
            else if (edges === RIGHT) setSide("left")
            else if (native === (win as unknown) && width > 800) {
                if (x < width * 0.4) setSide("right")
                else if (x > width * 0.6) setSide("left")
            }
        })
        const click = new Gtk.GestureClick({ button: 3, propagationPhase: Gtk.PropagationPhase.CAPTURE })
        click.connect("pressed", () => {
            click.set_state(Gtk.EventSequenceState.CLAIMED)
            if (!found.peek() || found.peek() === "question") return
            setHeld(true)
            // An open menu would take the first click on the card.
            for (let w: Gtk.Widget | null = win; w; w = w.get_parent()) if (w instanceof Gtk.Popover) w.popdown()
        })
        win.add_controller(motion)
        win.add_controller(click)
        // What opens later would be above the card.
        const map = win.connect("map", () => {
            if (win instanceof Gtk.Popover) return
            GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                if (watched.has(win)) {
                    card.visible = false
                    card.visible = true
                }
                return GLib.SOURCE_REMOVE
            })
        })
        const destroyed = win.connect("destroy", () => watched.delete(win))
        watched.set(win, () => {
            win.disconnect(map)
            win.disconnect(destroyed)
            win.remove_controller(motion)
            win.remove_controller(click)
        })
    }

    const windows = Gtk.Window.get_toplevels() as unknown as Gio.ListStore<Gtk.Window>
    const watchAll = () => {
        for (let i = 0; i < windows.get_n_items(); i++) watch(windows.get_item(i)!)
    }

    // The mouse in a menu isn't seen by the window around it, and GTK doesn't say when one opens.
    const watchMenus = (w: Gtk.Widget) => {
        if (!w.get_mapped()) return
        if (w instanceof Gtk.Popover) watch(w)
        for (let c = w.get_first_child(); c; c = c.get_next_sibling()) watchMenus(c)
    }

    createRoot((dispose) => {
        const end = () => {
            if (!stop) return
            stop = null
            setInspecting(false)
            windows.disconnect(added)
            unlock()
            GLib.source_remove(menus)
            for (const unwatch of watched.values()) unwatch()
            watched.clear()
            shown?.remove_css_class(MARK)
            Gtk.StyleContext.remove_provider_for_display(display, mark)
            card.destroy()
            dispose()
        }
        stop = end
        setInspecting(true)
        const { BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
        card = (
            <window
                name="css-finder"
                namespace="ags-css-finder"
                class="css-finder-window"
                application={app}
                layer={Astal.Layer.OVERLAY}
                anchor={side((s) => BOTTOM | (s === "left" ? LEFT : RIGHT))}
                visible
            >
                <Card
                    onChoose={(code) => {
                        end()
                        onChoose(code)
                    }}
                    onDone={() => {
                        end()
                        onEnd()
                    }}
                />
            </window>
        ) as Gtk.Window
        const added = windows.connect("items-changed", watchAll)
        const menus = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            if (pointedAt && !held.peek()) watchMenus(pointedAt)
            return GLib.SOURCE_CONTINUE
        })
        const unlock = locked.subscribe(() => locked.peek() && end())
        watchAll()
    })
}

/** Closes the settings to look at what is behind them, and opens them again at `path`. */
export function findFromSettings(onChoose: (code: string) => string) {
    closePopup("settings")
    findOnScreen(
        (code) => openPopup("settings", onChoose(code)),
        () => openPopup("settings"),
    )
}
