// Customize > Workspaces.
import { Gtk } from "ags/gtk4"
import { createState, createComputed, For } from "gnim"
import { prettyKeys } from "../../../shared/services/desktop/shortcuts"
import {
    addSpecial,
    lookField,
    moveSpecial,
    removeSpecial,
    workspaceLook,
    workspaceTitle,
} from "../../../shared/services/desktop/workspaces"
import { settings } from "../../../shared/settings/options"
import { WorkspaceLook } from "../../../shared/settings/types"
import { Icon } from "../../../shared/ui/Icon"
import { ColorRow } from "../rows/ColorRow"
import { IconRow } from "../rows/IconRow"
import ShortcutRow from "../rows/ShortcutRow"
import { ChoiceRow, percent, SliderRow, SwitchRow, TextRow } from "../rows/controls"
import { Block, Page, Section } from "../rows/layout"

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
    return (
        <box class="settings-row">
            <button class="disclosure" hexpand onClicked={() => setSelected(id)}>
                <box spacing={12}>
                    <Icon name={look((l) => l.icon || "auto_awesome")} size={20} class="accent" />
                    <label class="settings-title" label={look((l) => workspaceTitle(id, l))} hexpand halign={Gtk.Align.START} />
                    <label class="row-value" label={look((l) => (l.key ? prettyKeys(l.key) : "No shortcut"))} />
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
                    title="Show as"
                    option={own("look", "default")}
                    options={[
                        { id: "default", label: "Same as others" },
                        { id: "preview", label: "Preview" },
                        { id: "numbers", label: "Number or icon" },
                        { id: "dots", label: "Dot" },
                    ]}
                />
                <SwitchRow
                    title="Always in the bar"
                    hint="Even when it's empty"
                    option={own("pinned", false)}
                    visible={isSpecial((s) => !s)}
                />
            </Section>
            <Section title="Shortcuts">
                <ShortcutRow title="Open it" option={own("key", "")} />
                <ShortcutRow title="Move the focused window there" option={own("moveKey", "")} />
            </Section>
            <Section visible={isSpecial}>
                <box class="settings-row" spacing={6}>
                    <label class="settings-title" label="Order in the bar" hexpand halign={Gtk.Align.START} />
                    <button class="pill-button" onClicked={() => moveSpecial(ref.peek(), -1)}>
                        <label label="Earlier" />
                    </button>
                    <button class="pill-button" onClicked={() => moveSpecial(ref.peek(), 1)}>
                        <label label="Later" />
                    </button>
                </box>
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
                                {Array.from({ length: 5 }, (_, i) => (
                                    <Chip id={String(from + i + 1)} />
                                ))}
                            </box>
                        ))}
                    </Block>
                </Section>
                <Section title="Magic workspaces" hint="They open on top of the current workspace">
                    <box orientation={Gtk.Orientation.VERTICAL} class="settings-rows">
                        <For each={bar.specialWorkspaces.get((s) => s.map((w) => `special:${w.name}`))}>
                            {(id: string) => <MagicRow id={id} />}
                        </For>
                    </box>
                    <AddMagic />
                </Section>
                <Section title="In the overview">
                    <SliderRow
                        title="Size"
                        hint="Smaller when they don't all fit on the screen"
                        option={settings.overview.size}
                        min={160}
                        max={500}
                        step={10}
                        format={(v) => `${v} px`}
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
                </Section>
                <Section title="In the bar">
                    <ChoiceRow
                        title="Show as"
                        option={bar.workspaceStyle}
                        options={[
                            { id: "preview", label: "Preview" },
                            { id: "numbers", label: "Number" },
                            { id: "dots", label: "Dot" },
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
                    <SliderRow
                        title="Size of magic previews"
                        option={bar.magicPreviewSize}
                        min={0.5}
                        max={1}
                        step={0.05}
                        format={percent}
                        visible={bar.workspaceStyle.get((s) => s === "preview")}
                    />
                    <SwitchRow title="Show empty workspaces" hint="Otherwise only the ones with windows, and the one you're on" option={bar.showEmpty} />
                    <SliderRow
                        title="Show at least"
                        option={bar.minWorkspaces}
                        min={1}
                        max={10}
                        step={1}
                        visible={bar.showEmpty.get}
                    />
                    <SliderRow
                        title="Fit in the bar"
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
