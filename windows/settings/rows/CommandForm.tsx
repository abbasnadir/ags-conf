// Name, command and keys of a command of your own.
import { Gtk } from "ags/gtk4"
import { createComputed, createState, For } from "gnim"
import { getApps } from "../../../shared/lib/apps"
import { prettyKeys } from "../../../shared/lib/keys"
import { keysOf, saveCommand, Shortcut, works } from "../../../shared/services/desktop/shortcuts"
import { tell, tellCommand } from "../feedback"
import { keyRecorder } from "./KeyRecorder"

type App = { name: string; run: string }

const findApps = (query: string): App[] =>
    query.trim().length < 2
        ? []
        : getApps()
              .fuzzy_query(query)
              .slice(0, 4)
              .map((app) => ({ name: app.name, run: app.executable.replace(/\s*%[a-zA-Z]/g, "").trim() }))

const Line = ({ title, children }: { title: string; children?: JSX.Element | JSX.Element[] }) => (
    <box spacing={12}>
        <label class="settings-title" label={title} widthChars={9} xalign={0} valign={Gtk.Align.CENTER} />
        {children as JSX.Element}
    </box>
)

type Props = {
    /** null for a new one */
    shortcut: Shortcut | null
    /** the same on other keys, which gets the same name and command */
    more?: Shortcut[]
    onClose: () => void
}

export function CommandForm({ shortcut, more = [], onClose }: Props) {
    const before = { label: shortcut?.label ?? "", run: shortcut?.command ?? "", keys: shortcut && works(shortcut) ? keysOf(shortcut) : "" }
    const [keys, setKeys] = createState(before.keys)
    const [query, setQuery] = createState("")
    const apps = createComputed(() => findApps(query()))
    const recorder = keyRecorder({ keys, mine: before.keys, onKeys: setKeys })
    let name: Gtk.Entry
    let command: Gtk.Entry

    const typed = (self: Gtk.Entry, was: string) => setQuery(self.text === was ? "" : self.text)
    const pick = (app: App) => {
        name.text = app.name
        command.text = app.run
        setQuery("")
    }
    const save = async () => {
        const [label, run] = [name.text.trim(), command.text.trim()]
        if (!run) {
            command.grab_focus()
            return tell("Enter the command that you want to run", true)
        }
        const combo = keys.peek()
        onClose()
        const others = more.map((s) => [s, works(s) ? keysOf(s) : ""] as const)
        await saveCommand(shortcut, { label, run, keys: combo })
        for (const [s, itsKeys] of others) await saveCommand(s, { label, run, keys: itsKeys })
        tellCommand(run, `“${label || run}” saved${combo ? `, on ${prettyKeys(combo)}` : ". It has no keys yet"}`)
    }

    return (
        <box class="settings-row" orientation={Gtk.Orientation.VERTICAL} spacing={10}>
            <Line title="Name">
                <entry
                    hexpand
                    maxLength={80}
                    placeholderText="For example: Notes"
                    text={before.label}
                    onNotifyText={(self) => typed(self, before.label)}
                    onActivate={() => command.grab_focus()}
                    $={(self) => {
                        name = self
                        self.connect("map", () => self.grab_focus())
                    }}
                />
            </Line>
            <Line title="Command">
                <entry
                    hexpand
                    maxLength={4000}
                    placeholderText="Any command, for example: kitty -e btop"
                    text={before.run}
                    onNotifyText={(self) => typed(self, before.run)}
                    onActivate={save}
                    $={(self) => (command = self)}
                />
            </Line>
            <box spacing={6} visible={apps((a) => a.length > 0)}>
                <label class="hint" label="Or an app:" />
                <For each={apps}>
                    {(app: App) => (
                        <button class="chip" tooltipText={app.run} onClicked={() => pick(app)}>
                            <label label={app.name} ellipsize={3} maxWidthChars={16} />
                        </button>
                    )}
                </For>
            </box>
            <Line title="Keys">
                {recorder.button}
                {recorder.useAnyway}
                <box hexpand />
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={onClose}>
                    <label label="Cancel" />
                </button>
                <button class="pill-button primary" valign={Gtk.Align.CENTER} onClicked={save}>
                    <label label="Save" />
                </button>
            </Line>
            {recorder.notice}
        </box>
    )
}
