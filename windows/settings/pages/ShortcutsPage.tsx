// Customize > Shortcuts: every shortcut that does something, also those in hyprland.lua.
import { Gtk } from "ags/gtk4"
import { createComputed, createState, For, With } from "gnim"
import { getApps } from "../../../shared/lib/apps"
import { runTool } from "../../../shared/lib/tools"
import { prettyKeys } from "../../../shared/lib/keys"
import { HYPRLAND_CONFIG } from "../../../shared/lib/util"
import { describeKey, HyprKey, hyprKeys, leftovers } from "../../../shared/services/desktop/hyprland-keys"
import {
    addCommand,
    deleted,
    deleteShortcut,
    Group,
    removeCommand,
    resetShortcuts,
    Shortcut,
    shortcuts,
    works,
} from "../../../shared/services/desktop/shortcuts"
import { closePopup, openPopup } from "../../../shared/services/popups"
import { Icon } from "../../../shared/ui/Icon"
import { tell, tellCommand } from "../feedback"
import ShortcutRow from "../rows/ShortcutRow"
import { Block, Disclosure, Page, Row, Section } from "../rows/layout"

/** The one that is being added */
const [adding, setAdding] = createState<Shortcut | null>(null)

const isCommand = (s: Shortcut) => s.id.startsWith("command:")
/** Your own commands stay in the list without keys, or there would be no way to get rid of them. */
const listed = (s: Shortcut) => (works(s) || isCommand(s)) && s.id !== adding()?.id

function Rows({ groups }: { groups: Group[] }) {
    // Rows only change when shortcuts come, go or get another name, not with every new key.
    const rows = createComputed(() =>
        shortcuts()
            .filter((s) => groups.includes(s.group) && listed(s))
            .map((s) => `${s.id}\n${s.label}`),
    )
    return (
        <box orientation={Gtk.Orientation.VERTICAL} class="settings-rows">
            <For each={rows}>
                {(row: string) => {
                    const id = row.split("\n")[0]
                    const shortcut = shortcuts.peek().find((s) => s.id === id)!
                    return <ShortcutRow shortcut={() => shortcut} onDelete={() => (deleteShortcut(shortcut), tell(`“${shortcut.label}” deleted`))} />
                }}
            </For>
        </box>
    )
}

type Choice = { label: string; kind: string; pick: () => Shortcut; command?: string }

/** Everything that has no keys yet, apps, and what was typed as a command. */
function choices(query: string): Choice[] {
    const text = query.trim()
    const words = text.toLowerCase().split(/\s+/)
    const free = shortcuts()
        .filter((s) => !works(s) && words.every((w) => s.label.toLowerCase().includes(w)))
        .map((s) => ({ label: s.label, kind: s.group, pick: () => s }))
    if (!text) return free
    const apps = getApps()
        .fuzzy_query(text)
        .slice(0, 5)
        .map((app) => ({
            label: `Open ${app.name}`,
            kind: "App",
            pick: () => addCommand(app.executable.replace(/\s*%[a-zA-Z]/g, "").trim(), `Open ${app.name}`),
        }))
    return [...free, ...apps, { label: `Run “${text}”`, kind: "New command", pick: () => addCommand(text), command: text }]
}

function Add() {
    const [query, setQuery] = createState("")
    let entry: Gtk.Entry
    const found = createComputed(() => choices(query()))
    const pick = (choice: Choice | undefined) => {
        if (!choice) return
        setAdding(choice.pick())
        if (choice.command) tellCommand(choice.command, "New command added. Now press its keys")
        entry.text = ""
    }
    const done = () => {
        setAdding(null)
        entry.grab_focus()
    }
    const cancel = () => {
        const s = adding.peek()
        done()
        if (s && isCommand(s)) {
            removeCommand(s)
            tell("Not added")
        }
    }
    return (
        <Section>
            <Disclosure title="Add a shortcut" hint="For an app, any command, or anything the shell can do" onOpen={() => entry.grab_focus()}>
                <box visible={adding((a) => a !== null)}>
                    <With value={adding}>
                        {(s) => s && <ShortcutRow shortcut={() => s} record onDone={done} onDelete={cancel} />}
                    </With>
                </box>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={8} visible={adding((a) => a === null)}>
                    <label
                        class="hint"
                        label="Pick something below, or type an app or any command, for example: kitty -e btop. Commands stay on this PC and aren't shared with your settings."
                        xalign={0}
                        wrap
                    />
                    <entry
                        placeholderText="App, action or your own command"
                        $={(self) => (entry = self)}
                        onNotifyText={(self) => setQuery(self.text)}
                        onActivate={() => pick(found.peek()[0])}
                    />
                    <scrolledwindow hscrollbarPolicy={Gtk.PolicyType.NEVER} minContentHeight={200}>
                        <box orientation={Gtk.Orientation.VERTICAL}>
                            <For each={found}>
                                {(c: Choice) => (
                                    <button class="list-item" onClicked={() => pick(c)}>
                                        <box spacing={12}>
                                            <label label={c.label} hexpand xalign={0} ellipsize={3} />
                                            <label class="hint" label={c.kind} />
                                        </box>
                                    </button>
                                )}
                            </For>
                        </box>
                    </scrolledwindow>
                </box>
            </Disclosure>
        </Section>
    )
}

function Folded({ group }: { group: Group }) {
    const count = createComputed(() => shortcuts().filter((s) => s.group === group && listed(s)).length)
    return (
        <Disclosure
            title={group}
            visible={count((n) => n > 0)}
            end={(<label class="row-value" label={count(String)} />) as JSX.Element}
        >
            <Rows groups={[group]} />
        </Disclosure>
    )
}

const pill = (label: string, onClicked: () => void) => (
    <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={onClicked}>
        <label label={label} />
    </button>
)

const openFile = (path: string) => {
    closePopup("settings")
    runTool("files", { path })
}

/** What is left in the config of deleted shortcuts, and where */
function Leftovers() {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} visible={leftovers((l) => l.length > 0)}>
            <Row title="Deleted here, but still in the file" hint="They do nothing anymore. To clean up, delete these lines yourself." />
            <box orientation={Gtk.Orientation.VERTICAL}>
                <For each={leftovers}>
                    {(k: HyprKey) => (
                        <Row title={`Line ${k.line}: ${prettyKeys(k.keys)}`} hint={describeKey(k)}>
                            {pill("Open", () => openFile(k.file))}
                        </Row>
                    )}
                </For>
            </box>
        </box>
    )
}

export default function ShortcutsPage() {
    return (
        <Page
            title="Shortcuts"
            hint="Click the keys of one, then press the new ones"
            end={
                (
                    <box spacing={6}>
                        <button class="pill-button" valign={Gtk.Align.CENTER} visible={deleted((d) => d !== null)} onClicked={() => deleted.peek()?.undo()}>
                            <box spacing={6}>
                                <Icon name="undo" size={16} />
                                <label label={deleted((d) => `${d?.label ?? ""}. Undo`)} ellipsize={2} maxWidthChars={36} />
                            </box>
                        </button>
                        {pill("Show all at once", () => (closePopup("settings"), openPopup("shortcuts")))}
                    </box>
                ) as JSX.Element
            }
        >
            <Section visible={hyprKeys((k) => k === null)}>
                <Block
                    title="One line is missing in your hyprland.lua"
                    hint={
                        "Its shortcuts can't be shown and changed here yet. Link system/before.lua as the README says and " +
                        'make this the first line:\npcall(require, "ags.before")'
                    }
                />
            </Section>
            <Add />
            <Section title="The shell">
                <Rows groups={["Open", "Screenshots", "Personalization", "Power"]} />
            </Section>
            <Section title="Programs">
                <Rows groups={["Programs"]} />
            </Section>
            <Section title="Windows and media">
                <Folded group="Workspaces" />
                <Folded group="Windows" />
                <Folded group="Sound and brightness" />
            </Section>
            <Section>
                <Disclosure title="hyprland.lua" hint="Its shortcuts are in this list too. The file itself is only read, never changed.">
                    <Row title="Edit it yourself" hint="This list follows when you save the file">
                        {pill("Open", () => openFile(HYPRLAND_CONFIG))}
                    </Row>
                    <Leftovers />
                    <Row title="Undo every change made here" hint="Your own commands and the shortcuts of workspaces stay">
                        {pill("Reset", () => (resetShortcuts(), tell("Every change to shortcuts is undone")))}
                    </Row>
                </Disclosure>
            </Section>
        </Page>
    )
}
