// The button that shows the keys of a shortcut, and records new ones after a click.
import { Gdk, Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState, onCleanup } from "gnim"
import { hyprlandName, isEditing, parseKeys, prettyKeys } from "../../../shared/lib/keys"
import { pauseShortcuts, resumeShortcuts, shortcutUser } from "../../../shared/services/desktop/shortcuts"
import { popupOpen } from "../../../shared/services/popups"
import { tell } from "../feedback"

const MODIFIERS = /^(Shift|Control|Alt|Meta|Super|Hyper|ISO_Level3|Caps|Num)_?/
const TIMEOUT = 8000
/** The Copilot key, which xkb reports as something else on every layout */
const F23 = 201

/** Key name as Hyprland writes it, ignoring Shift ("1" rather than "exclam"). */
function keyName(keycode: number): string | null {
    const [ok, keyval] = Gdk.Display.get_default()!.translate_key(keycode, 0 as Gdk.ModifierType, 0)
    const name = ok && keycode !== F23 ? Gdk.keyval_name(keyval) : null
    if (name && MODIFIERS.test(name)) return null
    return hyprlandName(keyval, name) ?? `code:${keycode}`
}

function modifiers(state: Gdk.ModifierType) {
    const { SUPER_MASK, CONTROL_MASK, ALT_MASK, SHIFT_MASK } = Gdk.ModifierType
    const names = [
        [SUPER_MASK, "SUPER"],
        [CONTROL_MASK, "CTRL"],
        [ALT_MASK, "ALT"],
        [SHIFT_MASK, "SHIFT"],
    ] as const
    return names.filter(([mask]) => state & mask).map(([, name]) => name)
}

/** Only one button records at a time. */
let stopCurrent: (() => void) | null = null

/**
 * The parts of a recorder, to place them in a row. `keys` are shown now, and `mine` are fine to take although they are in
 * use. `onKeys` gets the new ones.
 */
export function keyRecorder({ keys: keysNow, mine = "", onKeys }: { keys: Accessor<string>; mine?: string; onKeys: (keys: string) => void }) {
    const [recording, setRecording] = createState(false)
    const [notice, setNotice] = createState("")
    const [conflict, setConflict] = createState<string | null>(null)
    const state = createComputed(() => (recording() ? "active" : keysNow() ? "" : "unset"))

    const accept = (keys: string) => {
        setConflict(null)
        setNotice("")
        onKeys(keys)
    }

    const record = (button: Gtk.Button) => {
        if (recording.peek()) return stopCurrent?.()
        stopCurrent?.()
        const root = button.get_root() as Gtk.Window | null
        if (!root) return

        const keys = new Gtk.EventControllerKey({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
        const stop = () => {
            stopCurrent = null
            clearTimeout(timer)
            unsubscribe()
            root.remove_controller(keys)
            resumeShortcuts()
            setRecording(false)
        }
        keys.connect("key-pressed", (_, keyval, keycode, state) => {
            const mods = modifiers(state)
            if (keyval === Gdk.KEY_Escape && mods.length === 0) return (stop(), true)
            const name = keyName(keycode)
            if (!name) return true
            stop()
            const combo = parseKeys([...mods, name].join(" + "))
            if (!combo) setNotice(`You couldn't use “${name.length === 1 ? name.toUpperCase() : prettyKeys(name)}” in your programs anymore. Hold Super, Ctrl or Alt with it.`)
            else if (combo === keysNow.peek()) tell(`${prettyKeys(combo)} is already set`)
            else if (combo === mine) accept(combo)
            else {
                shortcutUser(combo).then((user) => {
                    if (!user && !isEditing(combo)) return accept(combo)
                    setConflict(combo)
                    setNotice(user ? `You already use ${prettyKeys(combo)} for ${user}.` : `If you use ${prettyKeys(combo)} here, it stops working in your programs.`)
                })
            }
            return true
        })
        const unsubscribe = popupOpen("settings").subscribe(() => stopCurrent?.())
        const timer = setTimeout(() => {
            stop()
            setNotice("Your PC didn't receive a key. You can't use some keys, such as Fn.")
        }, TIMEOUT)
        root.add_controller(keys)
        stopCurrent = stop
        setNotice("")
        setConflict(null)
        setRecording(true)
        pauseShortcuts()
    }

    onCleanup(() => recording.peek() && stopCurrent?.())

    return {
        /** What is wrong with the keys that were pressed */
        notice: (
            <label class="error-text" label={notice} visible={notice((n) => n !== "")} halign={Gtk.Align.START} xalign={0} wrap />
        ) as JSX.Element,
        useAnyway: (
            <button class="pill-button" valign={Gtk.Align.CENTER} visible={conflict((c) => c !== null)} onClicked={() => accept(conflict.peek()!)}>
                <label label="Use anyway" />
            </button>
        ) as JSX.Element,
        button: (
            <button
                class={state((s) => `shortcut-keys ${s}`)}
                valign={Gtk.Align.CENTER}
                tooltipText="Click here, then press your keys. Press Escape to cancel."
                onClicked={record}
            >
                <box halign={Gtk.Align.CENTER}>
                    <label label="Press keys…" visible={recording} />
                    <label label={keysNow((k) => (k ? prettyKeys(k) : "Not set"))} visible={recording((r) => !r)} />
                </box>
            </button>
        ) as JSX.Element,
    }
}
