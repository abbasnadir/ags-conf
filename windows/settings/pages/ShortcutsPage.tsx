// Customize > Shortcuts: every shortcut, also those in hyprland.lua.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createComputed, createState, For } from "gnim"
import { runTool } from "../../../shared/lib/tools"
import { prettyKeys } from "../../../shared/lib/keys"
import { HOME } from "../../../shared/lib/util"
import { hyprKeys } from "../../../shared/services/desktop/hyprland-keys"
import { Group, keysOf, Shortcut, shortcuts } from "../../../shared/services/desktop/shortcuts"
import { closePopup, openPopup } from "../../../shared/services/popups"
import { settings } from "../../../shared/settings/options"
import { Icon } from "../../../shared/ui/Icon"
import ShortcutRow from "../rows/ShortcutRow"
import { Block, Disclosure, Page, Row, Section } from "../rows/layout"

function Rows({ pick }: { pick: (s: Shortcut) => boolean }) {
    // Rows only change when shortcuts come, go or get another name, not with every new key.
    const rows = createComputed(() => shortcuts().filter(pick).map((s) => `${s.id}\n${s.label}`))
    return (
        <box orientation={Gtk.Orientation.VERTICAL} class="settings-rows">
            <For each={rows}>
                {(row: string) => {
                    const id = row.split("\n")[0]
                    const shortcut = shortcuts.peek().find((s) => s.id === id)!
                    return <ShortcutRow shortcut={() => shortcut} onDelete={deleteCommand(id)} />
                }}
            </For>
        </box>
    )
}

function deleteCommand(id: string) {
    const command = id.match(/^command:(.*)/)?.[1]
    const { commands } = settings
    return command === undefined ? undefined : () => commands.set(commands.peek().filter((c) => c.id !== command))
}

function AddCommand() {
    const { commands } = settings
    let entry: Gtk.Entry
    const add = () => {
        const command = entry.text.trim()
        if (!command) return entry.grab_focus()
        commands.set([...commands.peek(), { id: GLib.uuid_string_random().slice(0, 8), command, keys: "" }])
        entry.text = ""
    }
    return (
        <box class="settings-row" spacing={6}>
            <entry hexpand placeholderText="Your own command, e.g. firefox" $={(self) => (entry = self)} onActivate={add} />
            <button class="pill-button" onClicked={add} valign={Gtk.Align.CENTER}>
                <label label="Add" />
            </button>
        </box>
    )
}

/** Long ones, so they are folded. */
function Folded({ group, hint }: { group: Group; hint: string }) {
    const count = createComputed(() => shortcuts().filter((s) => s.group === group).length)
    return (
        <Disclosure
            title={group}
            hint={hint}
            visible={count((n) => n > 0)}
            end={(<label class="row-value" label={count(String)} />) as JSX.Element}
        >
            <Rows pick={(s) => s.group === group} />
        </Disclosure>
    )
}

export default function ShortcutsPage() {
    const [query, setQuery] = createState("")
    const searching = query((q) => q.trim() !== "")
    const found = (s: Shortcut) => `${s.label} ${prettyKeys(keysOf(s))}`.toLowerCase().includes(query().toLowerCase().trim())
    const nothing = createComputed(() => !shortcuts().some(found))
    const missing = hyprKeys((k) => k === null)
    const main = (group: Group) => (
        <Section title={group}>
            <Rows pick={(s) => s.group === group && !s.more} />
            <Disclosure title="More" visible={shortcuts((all) => all.some((s) => s.group === group && !!s.more))}>
                <Rows pick={(s) => s.group === group && !!s.more} />
            </Disclosure>
        </Section>
    )
    return (
        <Page
            title="Shortcuts"
            hint="Click the keys of one, then press the new ones"
            end={
                (
                    <button
                        class="pill-button"
                        valign={Gtk.Align.CENTER}
                        onClicked={() => (closePopup("settings"), openPopup("shortcuts"))}
                    >
                        <box spacing={6}>
                            <Icon name="keyboard" size={16} />
                            <label label="Show all at once" />
                        </box>
                    </button>
                ) as JSX.Element
            }
        >
            <box class="search-field" spacing={8}>
                <Icon name="search" size={18} class="dim" />
                <entry hexpand placeholderText="Search by name or keys" onNotifyText={(self) => setQuery(self.text)} />
            </box>
            <Section visible={searching}>
                <Rows pick={(s) => searching() && found(s)} />
                <Block title="Nothing found" visible={nothing} />
            </Section>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={18} visible={searching((s) => !s)}>
                <Section>
                    <Block
                        title="One line is missing in your hyprland.lua"
                        hint={
                            "Its shortcuts can't be shown and changed here yet. Link system/before.lua as the README says and " +
                            'make this the first line:\npcall(require, "ags.before")'
                        }
                        visible={missing}
                    />
                    <Row
                        title="Read from your hyprland.lua"
                        hint="Save the file and this list follows. What you change here is kept next to it, the file itself is never touched."
                        visible={missing((m) => !m)}
                    >
                        <button
                            class="pill-button"
                            valign={Gtk.Align.CENTER}
                            onClicked={() => {
                                closePopup("settings")
                                runTool("files", { path: `${HOME}/.config/hypr/hyprland.lua` })
                            }}
                        >
                            <label label="Open the file" />
                        </button>
                    </Row>
                </Section>
                {main("Open")}
                {main("Screenshots")}
                {main("Look")}
                {main("Power")}
                <Section title="Programs">
                    <Rows pick={(s) => s.group === "Programs"} />
                    <AddCommand />
                </Section>
                <Section title="Hyprland">
                    <Folded group="Workspaces" hint="Also on the page of each workspace" />
                    <Folded group="Windows" hint="Focus, move, float, close" />
                    <Folded group="Sound and brightness" hint="Media keys" />
                </Section>
            </box>
        </Page>
    )
}
