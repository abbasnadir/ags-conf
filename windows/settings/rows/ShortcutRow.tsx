// Row to record a keyboard shortcut.
import { Gdk, Gtk } from "ags/gtk4"
import { createState, onCleanup } from "gnim"
import { hyprKeyUser } from "../../../shared/services/desktop/hyprland-keys"
import {
    parseKeys,
    pauseShortcuts,
    prettyKeys,
    releaseShortcut,
    resumeShortcuts,
    shortcutUser,
} from "../../../shared/services/desktop/shortcuts"
import { popupOpen } from "../../../shared/services/popups"
import { Option } from "../../../shared/settings/store"
import { Icon } from "../../../shared/ui/Icon"

const MODIFIERS = /^(Shift|Control|Alt|Meta|Super|Hyper|ISO_Level3|Caps|Num)_?/
const TIMEOUT = 8000

/** Key name as Hyprland writes it, ignoring Shift ("1" rather than "exclam"). */
function keyName(keycode: number): string | null {
    // xkb reports the Copilot key as something else on every layout
    if (keycode === 201) return "code:201"
    const [ok, keyval] = Gdk.Display.get_default()!.translate_key(keycode, 0 as Gdk.ModifierType, 0)
    const name = ok ? Gdk.keyval_name(keyval) : null
    if (name && MODIFIERS.test(name)) return null
    return name && /^\w+$/.test(name) ? name : `code:${keycode}`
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
    title: string
    hint?: string
    option: Option<string>
    fallback?: string
    /** takes the keys away from whatever has them */
    release?: (keys: string) => void
    onDelete?: () => void
}

export default function ShortcutRow({ title, hint, option, fallback, release = releaseShortcut, onDelete }: Props) {
    const [recording, setRecording] = createState(false)
    const [notice, setNotice] = createState("")
    const [conflict, setConflict] = createState<string | null>(null)

    const accept = (keys: string) => {
        release(keys)
        option.set(keys)
        setConflict(null)
        setNotice("")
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
            if (!combo) setNotice("Add Super, Ctrl or Alt")
            else if (combo !== option.peek()) {
                Promise.resolve(hyprKeyUser(combo) ?? shortcutUser(combo)).then((user) => {
                    if (!user) return accept(combo)
                    setConflict(combo)
                    setNotice(`${prettyKeys(combo)} is used by ${user}`)
                })
            }
            return true
        })
        const unsubscribe = popupOpen("settings").subscribe(() => stopCurrent?.())
        const timer = setTimeout(stop, TIMEOUT)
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
                <label class="settings-title" label={title} tooltipText={title} halign={Gtk.Align.START} ellipsize={3} maxWidthChars={40} />
                {hint && <label class="hint" label={hint} halign={Gtk.Align.START} ellipsize={3} maxWidthChars={48} />}
                <label class="error-text" label={notice} visible={notice((n) => n !== "")} halign={Gtk.Align.START} />
            </box>
            <button class="pill-button" visible={conflict((c) => c !== null)} onClicked={() => accept(conflict.peek()!)}>
                <label label="Use anyway" />
            </button>
            <button
                class={recording((r) => `shortcut-keys ${r ? "active" : ""}`)}
                tooltipText="Click, then press the keys. Escape cancels."
                onClicked={record}
            >
                <box halign={Gtk.Align.CENTER}>
                    <label label="Press keys…" visible={recording} />
                    <label label={option.get((k) => (k ? prettyKeys(k) : "Not set"))} visible={recording((r) => !r)} />
                </box>
            </button>
            <button
                class="icon-button small"
                tooltipText={option.get((k) => (k || !fallback ? "Remove" : `Back to ${prettyKeys(fallback)}`))}
                sensitive={option.get((k) => k !== "" || !!fallback)}
                onClicked={() => {
                    if (option.peek()) option.set("")
                    else if (fallback) accept(fallback)
                }}
            >
                <Icon name={option.get((k) => (k || !fallback ? "close" : "undo"))} size={16} />
            </button>
            {onDelete && (
                <button class="icon-button small" tooltipText="Delete" onClicked={onDelete}>
                    <Icon name="delete" size={16} />
                </button>
            )}
        </box>
    )
}
