// Customize > Workspaces.
import { Gtk } from "ags/gtk4"
import { createComputed, For } from "gnim"
import { hstate } from "../../../shared/lib/hyprland"
import { prettyKeys } from "../../../shared/lib/keys"
import { keysOf, shortcuts, workspaceShortcut, workspacesWithKeys } from "../../../shared/services/desktop/shortcuts"
import {
    addSpecial,
    lookField,
    nextWorkspace,
    removeSpecial,
    shortName,
    showSpecial,
    sorted,
    sortSpecials,
    usedWorkspaces,
    workspaceLook,
    workspaceTitle,
} from "../../../shared/services/desktop/workspaces"
import { settings } from "../../../shared/settings/options"
import { WorkspaceLook, WorkspaceStyle } from "../../../shared/settings/types"
import { Flow } from "../../../shared/ui/Flow"
import { Icon } from "../../../shared/ui/Icon"
import { detailOf, goBack, goOn, goTo } from "../nav"
import { ColorRow } from "../rows/ColorRow"
import { IconRow } from "../rows/IconRow"
import ShortcutRow from "../rows/ShortcutRow"
import { ChoiceRow, TextRow } from "../rows/controls"
import { draggable, dropList, moved } from "../rows/drag"
import { Block, LinkRow, Page, Section } from "../rows/layout"

const { bar } = settings
/** Workspace on the detail screen */
const selected = detailOf("workspaces")
const ref = selected((r) => r ?? "1")
const open = (id: string) => goTo(`workspaces/${id}`)
const isSpecial = ref((r) => r.startsWith("special:"))

/** "pinned" is what older versions saved. */
const hasOwnLook = (look: WorkspaceLook) => Object.entries(look).some(([key, value]) => key !== "pinned" && value)
/** The ones in use, the ones that were changed, and the ones with a shortcut */
const ids = createComputed(() => {
    const changed = Object.entries(settings.workspaces()).filter(([, look]) => hasOwnLook(look)).map(([id]) => id)
    const withKeys = workspacesWithKeys().filter((ref) => !ref.startsWith("special:"))
    return sorted([...usedWorkspaces(hstate()), ...changed, ...withKeys])
})
const magic = bar.specialWorkspaces.get((s) => s.map((w) => `special:${w.name}`))
/** Magic ones that only exist in hyprland.lua */
const foundMagic = createComputed(() => workspacesWithKeys().filter((r) => r.startsWith("special:") && !magic().includes(r)))
const STYLES: { id: WorkspaceStyle; label: string }[] = [
    { id: "preview", label: "Preview" },
    { id: "numbers", label: "Number or icon" },
    { id: "dots", label: "Dot" },
]
const ICONS = [
    "auto_awesome", "forum", "language", "code", "terminal", "folder", "music_note", "movie", "sports_esports", "mail",
    "school", "work", "edit_note", "brush", "photo_camera", "videocam", "shopping_cart", "home", "star", "favorite",
    "bolt", "science", "monitoring",
]

function Chip({ id }: { id: string }) {
    const look = workspaceLook(id)
    return (
        <button class="layout-chip" onClicked={() => open(id)}>
            <box spacing={6} halign={Gtk.Align.CENTER}>
                <box visible={look((l) => !!l.icon)}>
                    <Icon name={look((l) => l.icon ?? "")} size={16} />
                </box>
                <label label={createComputed(() => [...new Set([shortName(id), look().label])].filter(Boolean).join(" · "))} ellipsize={3} />
            </box>
        </button>
    )
}

function MagicRow({ id }: { id: string }) {
    const look = workspaceLook(id)
    const keys = createComputed(() => prettyKeys(keysOf(workspaceShortcut(id, "go"))) || "No shortcut")
    return (
        <box class="settings-row" $={(self) => draggable(self, "magic", id)}>
            <button class="disclosure" hexpand onClicked={() => open(id)}>
                <box spacing={12}>
                    <Icon name="drag_indicator" size={18} class="dim" />
                    <box visible={look((l) => !!l.icon)}>
                        <Icon name={look((l) => l.icon ?? "")} size={20} class="accent" />
                    </box>
                    <label class="settings-title" label={look((l) => workspaceTitle(id, l))} hexpand halign={Gtk.Align.START} />
                    <label class="row-value" label={keys} />
                    <Icon name="chevron_right" size={20} class="dim" />
                </box>
            </button>
        </box>
    )
}

function FoundRow({ id }: { id: string }) {
    const keys = shortcuts((all) => prettyKeys(all.filter((s) => s.purpose === `go ${id}`).map(keysOf).find(Boolean) ?? ""))
    return (
        <box class="settings-row" spacing={12}>
            <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                <label class="settings-title" label={id.replace("special:", "")} halign={Gtk.Align.START} />
                <label class="hint" label="From your hyprland.lua" halign={Gtk.Align.START} />
            </box>
            <label class="row-value" label={keys} />
            <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => showSpecial(id)}>
                <label label="Show in the bar" />
            </button>
        </box>
    )
}

function AddMagic() {
    let entry: Gtk.Entry
    const add = () => {
        const name = entry.text.trim()
        if (!name) return entry.grab_focus()
        open(addSpecial(name))
        entry.text = ""
    }
    return (
        <box class="settings-row" spacing={6}>
            <entry hexpand placeholderText="New magic workspace, e.g. Music" $={(self) => (entry = self)} onActivate={add} />
            <button class="pill-button" onClicked={add} valign={Gtk.Align.CENTER}>
                <label label="Add" />
            </button>
        </box>
    )
}

function Detail() {
    const own = <K extends keyof WorkspaceLook>(prop: K, fallback: NonNullable<WorkspaceLook[K]>) =>
        lookField(ref, prop, fallback)
    const title = createComputed(() => workspaceTitle(ref(), workspaceLook(ref())()))
    return (
        <Page title={title} onBack={goBack} visible={selected((s) => s !== null)}>
            <Section title="Look">
                <TextRow title="Name" option={own("label", "")} placeholder={title} />
                <IconRow title="Icon" option={own("icon", "")} icons={ICONS} allowNone />
                <ColorRow title="Color" option={own("color", "")} />
                <ChoiceRow
                    title="Show in the bar as"
                    hint={bar.workspaceStyle.get((s) => `The default is “${STYLES.find((o) => o.id === s)?.label}”, for all workspaces together`)}
                    option={own("look", "default")}
                    options={[{ id: "default", label: "Default" }, ...STYLES]}
                />
            </Section>
            <Section title="Shortcuts">
                <ShortcutRow title="Open it" shortcut={() => workspaceShortcut(ref(), "go")} />
                <ShortcutRow title="Move the focused window there" shortcut={() => workspaceShortcut(ref(), "move")} />
            </Section>
            <Section visible={isSpecial}>
                <box class="settings-row" spacing={6}>
                    <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                        <label class="settings-title" label="Remove this workspace" halign={Gtk.Align.START} />
                        <label class="hint" label="Its windows move to the current workspace" halign={Gtk.Align.START} />
                    </box>
                    <button
                        class="pill-button danger"
                        valign={Gtk.Align.CENTER}
                        onClicked={() => {
                            const old = ref.peek()
                            goBack()
                            removeSpecial(old)
                        }}
                    >
                        <label label="Remove" />
                    </button>
                </box>
            </Section>
        </Page>
    )
}

export default function WorkspacesPage() {
    return (
        <box>
            <Page title="Workspaces" hint="The ones with windows or a shortcut. Click one to give it a name, a look and shortcuts." visible={selected((s) => s === null)}>
                <Section title="Workspaces">
                    <Block>
                        <box spacing={6}>
                            <Flow items={ids} perLine={8}>
                                {(id) => <Chip id={id} />}
                            </Flow>
                            <button
                                class="icon-button"
                                valign={Gtk.Align.START}
                                tooltipText="Set up another one"
                                onClicked={() => open(nextWorkspace(ids.peek()))}
                            >
                                <Icon name="add" size={20} />
                            </button>
                        </box>
                    </Block>
                </Section>
                <Section title="Magic workspaces" hint="They open on top of the current workspace. Drag to sort them.">
                    <box
                        orientation={Gtk.Orientation.VERTICAL}
                        class="settings-rows"
                        $={(self) => dropList(self, self, "magic", (id, before) => sortSpecials(moved(magic.peek(), id, before)))}
                    >
                        <For each={magic}>
                            {(id: string) => <MagicRow id={id} />}
                        </For>
                    </box>
                    <box orientation={Gtk.Orientation.VERTICAL} class="settings-rows">
                        <For each={foundMagic}>
                            {(id: string) => <FoundRow id={id} />}
                        </For>
                    </box>
                    <AddMagic />
                </Section>
                <Section title="How they look">
                    <LinkRow title="In the bar" hint="Previews, numbers or dots, and empty ones" icon="toolbar" onClicked={() => goOn("bar/workspaces")} />
                    <LinkRow title="In the overview" hint="Size and background" icon="grid_view" onClicked={() => goOn("windows/overview")} />
                </Section>
            </Page>
            <Detail />
        </box>
    )
}
