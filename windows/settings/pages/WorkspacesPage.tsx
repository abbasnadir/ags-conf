// Customize > Workspaces.
import { Gtk } from "ags/gtk4"
import { createState, createComputed, For } from "gnim"
import { prettyKeys } from "../../../shared/lib/keys"
import { actionShortcut, keysOf, workspaceShortcut } from "../../../shared/services/desktop/shortcuts"
import {
    addSpecial,
    lookField,
    pinnedOption,
    removeSpecial,
    sortSpecials,
    workspaceLook,
    workspaceTitle,
} from "../../../shared/services/desktop/workspaces"
import { openPopup } from "../../../shared/services/popups"
import { settings } from "../../../shared/settings/options"
import { WorkspaceLook, WorkspaceStyle } from "../../../shared/settings/types"
import { Icon } from "../../../shared/ui/Icon"
import { ColorRow } from "../rows/ColorRow"
import { IconRow } from "../rows/IconRow"
import ShortcutRow from "../rows/ShortcutRow"
import { ChoiceRow, percent, SliderRow, SwitchRow, TextRow } from "../rows/controls"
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

const IDS = Array.from({ length: 10 }, (_, i) => String(i + 1))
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
                <SwitchRow
                    title="Always in the bar"
                    hint="Even when it's empty"
                    option={pinnedOption(ref)}
                    visible={isSpecial((s) => !s)}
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
            <Page title="Workspaces" hint="Click a workspace to change its name, look and shortcuts" visible={selected((s) => s === null)}>
                <Section title="Workspaces">
                    <Block>
                        {[0, 5].map((from) => (
                            <box spacing={6} homogeneous>
                                {IDS.slice(from, from + 5).map((id) => (
                                    <Chip id={id} />
                                ))}
                            </box>
                        ))}
                    </Block>
                </Section>
                <Section title="Magic workspaces" hint="They open on top of the current workspace. Drag them into the order you want.">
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
                <Section title="In the overview" hint="The screen that shows all workspaces at once">
                    <SliderRow title="Workspaces next to each other" option={settings.overview.perRow} min={2} max={8} step={1} />
                    <SliderRow
                        title="Size"
                        hint="100% is as big as all of them fit on the screen"
                        option={settings.overview.scale}
                        min={0.4}
                        max={1}
                        step={0.05}
                        format={percent}
                    />
                    <SliderRow
                        title="Size of magic workspaces"
                        hint="Compared to the others"
                        option={settings.overview.magicSize}
                        min={0.5}
                        max={1}
                        step={0.05}
                        format={percent}
                    />
                    <Row title="See how it looks" hint={overviewKeys}>
                        <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => openPopup("overview")}>
                            <label label="Open the overview" />
                        </button>
                    </Row>
                </Section>
                <Section title="In the bar">
                    <ChoiceRow title="Show as" hint="Each workspace can also have its own" option={bar.workspaceStyle} options={STYLES} />
                    <Block
                        title="Always there"
                        hint="Also when they're empty. The others come and go with their windows."
                    >
                        <box spacing={6} homogeneous>
                            {IDS.map((id) => {
                                const pinned = pinnedOption(createState(id)[0])
                                return (
                                    <button
                                        class={pinned.get((p) => `chip ${p ? "active" : ""}`)}
                                        onClicked={() => pinned.set(!pinned.peek())}
                                    >
                                        <label label={id} />
                                    </button>
                                )
                            })}
                        </box>
                    </Block>
                    <SliderRow
                        title="Size of previews"
                        option={bar.previewSize}
                        min={0.5}
                        max={1}
                        step={0.05}
                        format={percent}
                        visible={bar.workspaceStyle.get((s) => s === "preview")}
                    />
                    <SliderRow
                        title="Size of magic previews"
                        option={bar.magicPreviewSize}
                        min={0.5}
                        max={1}
                        step={0.05}
                        format={percent}
                        visible={bar.workspaceStyle.get((s) => s === "preview")}
                    />
                    <SliderRow
                        title="Fit in the bar"
                        hint="The ones that are always there stay, even when it's more"
                        option={bar.maxWorkspaces}
                        min={2}
                        max={12}
                        step={1}
                        visible={bar.overflow.get((o) => o !== "all")}
                    />
                    <ChoiceRow
                        title="Put the rest"
                        option={bar.overflow}
                        options={[
                            { id: "menu", label: "In a menu" },
                            { id: "rows", label: "Second row" },
                            { id: "all", label: "In the bar" },
                        ]}
                    />
                </Section>
            </Page>
            <Detail />
        </box>
    )
}
