// Customize > Shortcuts: your own commands with a name and keys, and the keys of everything that is built in.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState, For, With } from "gnim"
import { runTool } from "../../../shared/lib/tools"
import { prettyKeys } from "../../../shared/lib/keys"
import { HYPRLAND_CONFIG } from "../../../shared/lib/util"
import { bringBack, codeOf, describeKey, HyprKey, hyprKeys, leftovers, submapKeys } from "../../../shared/services/desktop/shortcuts/hyprland-keys"
import {
    deleted,
    Group,
    GROUPS,
    listOfGroup,
    replaced,
    replacedBy,
    resetShortcuts,
    Shortcut,
    shortcuts,
} from "../../../shared/services/desktop/shortcuts/shortcuts"
import { askAgain, newShortcuts, otherShortcuts, setSharing, sharing } from "../../../shared/services/desktop/shortcuts/shared-shortcuts"
import { closePopup, openPopup } from "../../../shared/services/popups"
import { Icon } from "../../../shared/ui/Icon"
import { tell } from "../feedback"
import { goOn } from "../nav"
import { CommandForm } from "../rows/CommandForm"
import ShortcutRow from "../rows/ShortcutRow"
import { PillButton } from "../rows/buttons"
import { Block, Disclosure, LinkRow, Page, Row, Section } from "../rows/layout"

/** The command whose form is open: its id, "new", or "" for none */
const [editing, setEditing] = createState("")
const close = () => setEditing("")

/** One thing to do, with all of its keys */
function Item({ all }: { all: Shortcut[] }) {
    const [shortcut, ...more] = all
    const open = editing((id) => id === shortcut.id)
    return (
        <box orientation={Gtk.Orientation.VERTICAL}>
            <box orientation={Gtk.Orientation.VERTICAL} visible={open((o) => !o)}>
                <ShortcutRow
                    shortcut={() => shortcut}
                    more={more}
                    onEdit={shortcut.command === undefined ? undefined : () => setEditing(shortcut.id)}
                />
            </box>
            <With value={open}>{(o) => o && <CommandForm shortcut={shortcut} more={more} onClose={close} />}</With>
        </box>
    )
}

/** What is built in stays in the list without keys, so that it can always get some. Null for the ones that were replaced. */
function Rows({ group }: { group: Group | null }) {
    // Rows only change when shortcuts come, go or are edited, not with every new key.
    const rows = createComputed(() =>
        (group ? listOfGroup(group) : replaced().map((s) => [s])).map((all) => JSON.stringify([all.map((s) => s.id), all[0].label, all[0].command])),
    )
    return (
        <box orientation={Gtk.Orientation.VERTICAL} class="settings-rows">
            <For each={rows}>
                {(row: string) => <Item all={(JSON.parse(row)[0] as string[]).map((id) => shortcuts.peek().find((s) => s.id === id)!)} />}
            </For>
        </box>
    )
}

function Commands() {
    return (
        <Section title="Your commands">
            <Rows group="Your commands" />
            <box orientation={Gtk.Orientation.VERTICAL}>
                <With value={editing((id) => id === "new")}>
                    {(open) =>
                        open ? (
                            <CommandForm shortcut={null} onClose={close} />
                        ) : (
                            <LinkRow title="Add a command" icon="add" onClicked={() => setEditing("new")} />
                        )
                    }
                </With>
            </box>
        </Section>
    )
}

/** On a folded part, so that nobody thinks that what is in there is missing */
const badge = (text: Accessor<string>) => (<label class="shortcut-badge" label={text} visible={text((t) => t !== "")} valign={Gtk.Align.CENTER} />) as JSX.Element

function Folded({ group }: { group: Group }) {
    const lent = createComputed(() => {
        const count = shortcuts().filter((s) => s.group === group && replacedBy(s)?.chosen).length
        return count ? `${count} replaced by hyprland.lua` : ""
    })
    return (
        <Disclosure title={group} end={badge(lent)} visible={shortcuts((all) => all.some((s) => s.group === group))}>
            <Rows group={group} />
        </Disclosure>
    )
}

const openFile = (path: string) => {
    closePopup("settings")
    runTool("files", { path })
}

/** What is left in the config of deleted shortcuts, and where */
function Leftovers() {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} visible={leftovers((l) => l.length > 0)}>
            <Row title="Switched off, but still in the file" />
            <box orientation={Gtk.Orientation.VERTICAL}>
                <For each={leftovers}>
                    {(k: HyprKey) => (
                        <Row title={`Line ${k.line}: ${prettyKeys(k.keys)}`} hint={describeKey(k)}>
                            <PillButton label="Bring back" onClicked={() => (bringBack(k), tell(`${prettyKeys(k.keys)} is back`))} />
                            <PillButton label="Open" onClicked={() => openFile(k.file)} />
                        </Row>
                    )}
                </For>
            </box>
        </box>
    )
}

function InSubmaps() {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} visible={submapKeys((l) => l.length > 0)}>
            <Row title="Shortcuts in submaps" hint="You can only change these in the file." />
            <box orientation={Gtk.Orientation.VERTICAL}>
                <For each={submapKeys}>
                    {(k: HyprKey) => (
                        <Row title={`${k.submap}: ${prettyKeys(k.keys)}`} hint={`${describeKey(k)}\n${codeOf(k)}`}>
                            <PillButton label="Open" onClicked={() => openFile(k.file)} />
                        </Row>
                    )}
                </For>
            </box>
        </box>
    )
}

function Sharing() {
    const change = (self: Gtk.Switch) => {
        if (self.active === sharing.peek()) return
        if (!setSharing(self.active)) tell("The shell can't write to your settings folder", true)
        self.active = sharing.peek()
    }
    return (
        <Section title="Sharing">
            <Row
                title="Your settings folder has other shortcuts"
                hint="They came from somebody else or another PC. You can look at them before you choose which ones to use."
                visible={otherShortcuts((o) => o !== null)}
            >
                <PillButton label="Show" onClicked={() => {
                    if (!newShortcuts.peek()) askAgain()
                    goOn("system")
                }} />
            </Row>
            <Row
                title="Share my shortcuts"
                hint={newShortcuts((n) =>
                    n
                        ? "Choose first if you want to use the shortcuts that are in your settings folder."
                        : "People you share your settings folder with can choose to use your keys for the shell, such as those for the sidebar and screenshots. Your commands and all other shortcuts are never shared.",
                )}
            >
                <switch valign={Gtk.Align.CENTER} sensitive={newShortcuts((n) => n === null)} active={sharing} onNotifyActive={change} />
            </Row>
        </Section>
    )
}

export default function ShortcutsPage() {
    return (
        <Page
            title="Shortcuts"
            hint="You can click the keys of a shortcut to change them."
            end={
                (
                    <box spacing={6}>
                        <button class="pill-button" valign={Gtk.Align.CENTER} visible={deleted((d) => d !== null)} onClicked={() => deleted.peek()?.undo()}>
                            <box spacing={6}>
                                <Icon name="undo" size={16} />
                                <label label={deleted((d) => `${d?.label ?? ""}. Undo`)} ellipsize={2} maxWidthChars={36} />
                            </box>
                        </button>
                        <PillButton label="Show all at once" onClicked={() => (closePopup("settings"), openPopup("shortcuts"))} />
                    </box>
                ) as JSX.Element
            }
        >
            <Section visible={hyprKeys((k) => k === null)}>
                <Block
                    title="Your hyprland.lua is missing one line"
                    hint={
                        "You can't see or change its shortcuts here yet. Link system/hyprland/before.lua as described in the README, then " +
                        'make this the first line of the file:\npcall(require, "ags.before")'
                    }
                />
            </Section>
            <Section
                title="Same keys twice"
                hint="These shortcuts from your hyprland.lua don't work, because the shell uses the same keys. Click “Use this one” to use yours instead."
                visible={replaced((r) => r.length > 0)}
            >
                <Rows group={null} />
            </Section>
            <Commands />
            <Section title="Built in">
                {GROUPS.filter((g) => g !== "Your commands").map((group) => (
                    <Folded group={group} />
                ))}
            </Section>
            <Sharing />
            <Section>
                <Disclosure title="hyprland.lua" end={badge(leftovers((l) => (l.length ? `${l.length} switched off` : "")))}>
                    <Row title="Open the file" hint="Your changes on this page never edit this file.">
                        <PillButton label="Open" onClicked={() => openFile(HYPRLAND_CONFIG)} />
                    </Row>
                    <Leftovers />
                    <InSubmaps />
                    <Row title="Undo all changes" hint="You keep your commands and workspaces.">
                        <PillButton label="Reset" onClicked={() => (resetShortcuts(), tell("Your changes to shortcuts are undone"))} />
                    </Row>
                </Disclosure>
            </Section>
        </Page>
    )
}
