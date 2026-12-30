// Row with the name of a shortcut, its keys, and a button for its command: your own ones open to be edited, for all others
// it shows what they run. The same on more keys is one row.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState } from "gnim"
import { prettyKeys } from "../../../shared/lib/keys"
import { deleteShortcut, keysOf, replacedBy, runs, setKeys, Shortcut, twins, useInstead, works } from "../../../shared/services/desktop/shortcuts"
import { animated } from "../../../shared/settings/animations"
import { Icon } from "../../../shared/ui/Icon"
import { tell } from "../feedback"
import { goOn } from "../nav"
import { keyRecorder } from "./KeyRecorder"

type Props = {
    /** may change, e.g. with the workspace on the page */
    shortcut: () => Shortcut
    /** the same on other keys */
    more?: Shortcut[]
    /** instead of the name of the shortcut */
    title?: string
    /** opens the form of a command */
    onEdit?: () => void
}

const isCommand = (s: Shortcut) => s.command !== undefined || s.group === "Your commands"

/** The keys of one, with what there is to say about them */
function keyLine(shortcut: () => Shortcut) {
    // Something else can have the keys that it has in hyprland.lua.
    const keys = createComputed(() => (works(shortcut()) ? keysOf(shortcut()) : ""))
    const others = createComputed(() => twins(shortcut()))
    const instead = createComputed(() => replacedBy(shortcut()))
    const recorder = keyRecorder({
        keys,
        onKeys(combo) {
            setKeys(shortcut(), combo)
            tell(`Saved: ${prettyKeys(combo)} for “${shortcut().label}”`)
        },
    })
    const remove = () => {
        const { label } = shortcut()
        const was = keys.peek()
        deleteShortcut(shortcut())
        tell(isCommand(shortcut()) ? `“${label}” deleted` : `${prettyKeys(was)} removed from “${label}”`)
    }
    const note = (text: Accessor<string>) => (
        <label class="hint accent" label={text} visible={text((t) => t !== "")} halign={Gtk.Align.START} xalign={0} wrap />
    )
    return {
        notes: (
            <box orientation={Gtk.Orientation.VERTICAL}>
                {note(others((names) => (names.length ? `Also: ${names.join(", ")}` : "")))}
                {note(instead((r) => (r ? `${prettyKeys(r.keys)} does “${r.by}” instead` : "")))}
                {recorder.notice}
            </box>
        ) as JSX.Element,
        before: (
            <box spacing={8} valign={Gtk.Align.CENTER}>
                <button
                    class="pill-button"
                    valign={Gtk.Align.CENTER}
                    visible={instead((r) => r !== null)}
                    onClicked={() => useInstead(shortcut())}
                >
                    <label label="Use this one" />
                </button>
                {recorder.useAnyway}
                {recorder.button}
            </box>
        ) as JSX.Element,
        remove: (
            <button
                class="icon-button small on-hover"
                valign={Gtk.Align.CENTER}
                tooltipText={isCommand(shortcut()) ? "Delete" : "Remove the keys"}
                sensitive={isCommand(shortcut()) ? true : keys((k) => k !== "")}
                onClicked={remove}
            >
                <Icon name={isCommand(shortcut()) ? "delete" : "close"} size={16} />
            </button>
        ) as JSX.Element,
    }
}

export default function ShortcutRow({ shortcut, more = [], title, onEdit }: Props) {
    const [open, setOpen] = createState(false)
    const lines = [shortcut, ...more.map((s) => () => s)].map(keyLine)
    const commandButton = (
        <button
            class={open((o) => `icon-button small ${o ? "active" : ""}`)}
            valign={Gtk.Align.CENTER}
            tooltipText={onEdit ? "See or change the command" : "See the command"}
            onClicked={onEdit ?? (() => setOpen(!open.peek()))}
        >
            <Icon name={onEdit ? "edit" : "code"} size={16} />
        </button>
    ) as JSX.Element
    return (
        <box class="settings-row shortcut-item" orientation={Gtk.Orientation.VERTICAL}>
            <box spacing={8}>
                <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                    <label class="settings-title" label={title ?? shortcut().label} halign={Gtk.Align.START} ellipsize={3} maxWidthChars={40} />
                    {lines.map((l) => l.notes)}
                </box>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={6} valign={Gtk.Align.CENTER}>
                    {lines.map((line, i) => (
                        <box spacing={8} halign={Gtk.Align.END}>
                            {line.before}
                            {i === 0 ? commandButton : <box widthRequest={28} />}
                            {line.remove}
                        </box>
                    ))}
                </box>
            </box>
            {!onEdit && (
                <revealer revealChild={open} transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN} transitionDuration={animated(160)}>
                    <box spacing={12}>
                        <label
                            class="shortcut-command"
                            label={createComputed(() => runs(shortcut()))}
                            hexpand
                            xalign={0}
                            wrap
                            wrapMode={2}
                            selectable
                            focusable={false}
                        />
                        {shortcut().tool && (
                            <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => goOn("system")}>
                                <label label="Change the program" />
                            </button>
                        )}
                    </box>
                </revealer>
            )}
        </box>
    )
}
