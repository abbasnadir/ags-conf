// Row to record a keyboard shortcut.
import { Gdk, Gtk } from "ags/gtk4"
import { createComputed, createState, onCleanup } from "gnim"
import { hyprlandName, isEditing, parseKeys, prettyKeys } from "../../../shared/lib/keys"
import {
    keysOf,
    pauseShortcuts,
    resumeShortcuts,
    setKeys,
    Shortcut,
    shortcutUser,
} from "../../../shared/services/desktop/shortcuts"
import { popupOpen } from "../../../shared/services/popups"
import { Icon } from "../../../shared/ui/Icon"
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

/** Only one row records at a time. */
let stopCurrent: (() => void) | null = null

type Props = {
    /** may change, e.g. with the workspace on the page */
    shortcut: () => Shortcut
    /** instead of the name of the shortcut */
    title?: string
    /** waits for keys as soon as it is shown */
    record?: boolean
    onDone?: () => void
    /** Without it the row stays when its keys are removed. */
    onDelete?: () => void
}

export default function ShortcutRow({ shortcut, title, record: atOnce, onDone, onDelete }: Props) {
    const name = title ?? shortcut().label
    const keysNow = createComputed(() => keysOf(shortcut()))
    const [recording, setRecording] = createState(false)
    const [notice, setNotice] = createState("")
    const [conflict, setConflict] = createState<string | null>(null)

    const accept = (keys: string) => {
        setKeys(shortcut(), keys)
        setConflict(null)
        setNotice("")
        const { label } = shortcut()
        tell(keys ? `Saved: ${prettyKeys(keys)} for “${label}”` : `“${label}” has no keys now`)
        onDone?.()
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
            if (!combo) setNotice(`Programs couldn't use “${name.length === 1 ? name.toUpperCase() : prettyKeys(name)}” anymore. Hold Super, Ctrl or Alt with it.`)
            else if (combo === keysNow.peek()) tell(`${prettyKeys(combo)} is already set`)
            else {
                shortcutUser(combo).then((user) => {
                    if (!user && !isEditing(combo)) return accept(combo)
                    setConflict(combo)
                    setNotice(user ? `${prettyKeys(combo)} is used by ${user}` : `${prettyKeys(combo)} won't do its usual job in programs anymore`)
                })
            }
            return true
        })
        const unsubscribe = popupOpen("settings").subscribe(() => stopCurrent?.())
        const timer = setTimeout(() => {
            stop()
            setNotice("No key arrived. Some, such as Fn, never reach the PC.")
        }, TIMEOUT)
        root.add_controller(keys)
        stopCurrent = stop
        setNotice("")
        setConflict(null)
        setRecording(true)
        pauseShortcuts()
    }

    onCleanup(() => recording.peek() && stopCurrent?.())

    return (
        <box class="settings-row" spacing={8}>
            <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                <label class="settings-title" label={name} tooltipText={name} halign={Gtk.Align.START} ellipsize={3} maxWidthChars={40} />
                <label class="error-text" label={notice} visible={notice((n) => n !== "")} halign={Gtk.Align.START} xalign={0} wrap />
            </box>
            <button class="pill-button" visible={conflict((c) => c !== null)} onClicked={() => accept(conflict.peek()!)}>
                <label label="Use anyway" />
            </button>
            <button
                class={recording((r) => `shortcut-keys ${r ? "active" : ""}`)}
                tooltipText="Click, then press the keys. Escape cancels."
                onClicked={record}
                $={(self) => atOnce && setTimeout(() => record(self), 50)}
            >
                <box halign={Gtk.Align.CENTER}>
                    <label label="Press keys…" visible={recording} />
                    <label label={keysNow((k) => (k ? prettyKeys(k) : "Not set"))} visible={recording((r) => !r)} />
                </box>
            </button>
            <button
                class="icon-button small"
                tooltipText="Delete"
                sensitive={onDelete ? true : keysNow((k) => k !== "")}
                onClicked={onDelete ?? (() => accept(""))}
            >
                <Icon name="delete" size={16} />
            </button>
        </box>
    )
}
