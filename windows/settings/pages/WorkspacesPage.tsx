// Customize > Workspaces.
import { Gtk } from "ags/gtk4"
import { createState, createComputed, For } from "gnim"
import { hstate } from "../../../shared/lib/hyprland"
import { prettyKeys } from "../../../shared/lib/keys"
import { actionShortcut, keysOf, workspaceShortcut } from "../../../shared/services/desktop/shortcuts"
import {
    addSpecial,
    lookField,
    nextWorkspace,
    removeSpecial,
    sortSpecials,
    usedWorkspaces,
    workspaceLook,
    workspaceTitle,
} from "../../../shared/services/desktop/workspaces"
import { openPopup } from "../../../shared/services/popups"
import { settings } from "../../../shared/settings/options"
import { WorkspaceLook, WorkspaceStyle } from "../../../shared/settings/types"
import { Flow } from "../../../shared/ui/Flow"
import { Icon } from "../../../shared/ui/Icon"
import { ColorRow } from "../rows/ColorRow"
import { IconRow } from "../rows/IconRow"
import ShortcutRow from "../rows/ShortcutRow"
import { ChoiceRow, percent, SliderRow, TextRow } from "../rows/controls"
import { draggable, dropList, moved } from "../rows/drag"
import { Block, Page, Row, Section } from "../rows/layout"

const { bar } = settings
/** Workspace on the detail screen */
const [selected, setSelected] = createState<string | null>(null)
const ref = selected((r) => r ?? "1")
const isSpecial = ref((r) => r.startsWith("special:"))

/** Leaves the detail screen; false when there was none. */
export function closeWorkspace() {
    const open = selected.peek() !== null
    setSelected(null)
    return open
}

/** "pinned" is what older versions saved. */
const hasOwnLook = (look: WorkspaceLook) => Object.entries(look).some(([key, value]) => key !== "pinned" && value)
/** The ones in use and the ones that were changed */
const ids = createComputed(() => {
    const changed = Object.entries(settings.workspaces()).filter(([, look]) => hasOwnLook(look)).map(([id]) => Number(id))
    return [...new Set([...usedWorkspaces(hstate()), ...changed])].sort((a, b) => a - b).map(String)
})
const magic = bar.specialWorkspaces.get((s) => s.map((w) => `special:${w.name}`))
const STYLES: { id: WorkspaceStyle; label: string }[] = [
    { id: "preview", label: "Preview" },
    { id: "numbers", label: "Number or icon" },
    { id: "dots", label: "Dot" },
]
const overviewKeys = createComputed(() => {
    const keys = keysOf(actionShortcut("overview"))
    return keys ? `Or press ${prettyKeys(keys)}` : ""
})

const ICONS = [
    "auto_awesome", "forum", "language", "code", "terminal", "folder", "music_note", "movie", "sports_esports", "mail",
    "school", "work", "edit_note", "brush", "photo_camera", "videocam", "shopping_cart", "home", "star", "favorite",
    "bolt", "science", "monitoring",
]

function Chip({ id }: { id: string }) {
    const look = workspaceLook(id)
    return (
        <button class="layout-chip" onClicked={() => setSelected(id)}>
            <box spacing={6} halign={Gtk.Align.CENTER}>
                <box visible={look((l) => !!l.icon)}>
                    <Icon name={look((l) => l.icon ?? "")} size={16} />
                </box>
                <label label={look((l) => (l.label ? `${id} · ${l.label}` : id))} ellipsize={3} />
            </box>
        </button>
    )
}

function MagicRow({ id }: { id: string }) {
    const look = workspaceLook(id)
    const keys = createComputed(() => prettyKeys(keysOf(workspaceShortcut(id, "go"))) || "No shortcut")
    return (
        <box class="settings-row" $={(self) => draggable(self, "magic", id)}>
            <button class="disclosure" hexpand onClicked={() => setSelected(id)}>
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

function AddMagic() {
    let entry: Gtk.Entry
    const add = () => {
        const name = entry.text.trim()
        if (!name) return entry.grab_focus()
        setSelected(addSpecial(name))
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
        <Page title={title} onBack={closeWorkspace} visible={selected((s) => s !== null)}>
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
                            closeWorkspace()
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
            <Page title="Workspaces" hint="They come and go with your windows. Click one to give it a name, a look and shortcuts." visible={selected((s) => s === null)}>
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
                                onClicked={() => setSelected(String(nextWorkspace(ids.peek().map(Number))))}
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
                    <AddMagic />
                </Section>
                <Section title="In the bar">
                    <ChoiceRow title="Show as" option={bar.workspaceStyle} options={STYLES} />
                    <ChoiceRow
                        title="Empty workspaces"
                        option={bar.emptyWorkspaces}
                        options={[
                            { id: "hide", label: "Hide" },
                            { id: "next", label: "Show the next one" },
                        ]}
                    />
                    <ChoiceRow
                        title="When there is no room left"
                        option={bar.overflow}
                        options={[
                            { id: "menu", label: "Menu" },
                            { id: "rows", label: "Second row" },
                        ]}
                    />
                    <SliderRow
                        title="Size of previews"
                        option={bar.previewSize}
                        min={0.5}
                        max={1}
                        step={0.05}
                        format={percent}
                        visible={bar.workspaceStyle.get((s) => s === "preview")}
                    />
                </Section>
                <Section title="In the overview">
                    <SliderRow title="Size" option={settings.overview.scale} min={0.4} max={1} step={0.05} format={percent} />
                    <Row title="See how it looks" hint={overviewKeys}>
                        <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => openPopup("overview")}>
                            <label label="Open" />
                        </button>
                    </Row>
                </Section>
            </Page>
            <Detail />
        </box>
    )
}
