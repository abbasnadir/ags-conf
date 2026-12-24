import { Gtk } from "ags/gtk4"
import { createComputed, createState } from "gnim"
import { WorkspaceLook, settings } from "../../lib/settings"
import { Icon } from "../../lib/icons"
import { addSpecial, lookField, moveSpecial, removeSpecial, workspaceLook, workspaceTitle } from "../../services/workspaces"
import { ChoiceRow, ColorRow, Flow, IconRow, Section, SliderRow, SwitchRow, TextRow } from "./common"
import ShortcutRow from "./ShortcutRow"

const { bar } = settings
const [ref, setRef] = createState("1")
const isSpecial = ref((r) => r.startsWith("special:"))

const ICONS = [
    "auto_awesome", "forum", "language", "code", "terminal", "folder", "music_note", "movie", "sports_esports", "mail",
    "school", "work", "edit_note", "brush", "photo_camera", "videocam", "shopping_cart", "home", "star", "favorite",
    "bolt", "science", "monitoring",
]

function Chip({ id }: { id: string }) {
    const look = workspaceLook(id)
    return (
        <button class={ref((r) => `layout-chip ${r === id ? "active" : ""}`)} onClicked={() => setRef(id)}>
            <box spacing={6} halign={Gtk.Align.CENTER}>
                <box visible={look((l) => !!l.icon)}>
                    <Icon name={look((l) => l.icon ?? "")} size={16} />
                </box>
                <label label={look((l) => l.label || (id.startsWith("special:") ? workspaceTitle(id, l) : id))} />
            </box>
        </button>
    )
}

function AddMagic() {
    let entry: Gtk.Entry
    const add = () => {
        const name = entry.text.trim()
        if (!name) return entry.grab_focus()
        setRef(addSpecial(name))
        entry.text = ""
    }
    return (
        <box spacing={6}>
            <entry hexpand placeholderText="New magic workspace, e.g. Music" $={(self) => (entry = self)} onActivate={add} />
            <button class="pill-button" onClicked={add}>
                <label label="Add" />
            </button>
        </box>
    )
}

function Editor() {
    const own = <K extends keyof WorkspaceLook>(prop: K, fallback: NonNullable<WorkspaceLook[K]>) =>
        lookField(ref, prop, fallback)
    const title = createComputed(() => workspaceTitle(ref(), workspaceLook(ref())()))
    return (
        <box class="card" orientation={Gtk.Orientation.VERTICAL} spacing={12}>
            <box spacing={6}>
                <label class="settings-heading" label={title} hexpand halign={Gtk.Align.START} />
                <box spacing={6} visible={isSpecial}>
                    <button class="icon-button small" tooltipText="Move left" onClicked={() => moveSpecial(ref.peek(), -1)}>
                        <Icon name="arrow_back" size={18} />
                    </button>
                    <button class="icon-button small" tooltipText="Move right" onClicked={() => moveSpecial(ref.peek(), 1)}>
                        <Icon name="arrow_forward" size={18} />
                    </button>
                    <button
                        class="pill-button"
                        tooltipText="Its windows move to the current workspace"
                        onClicked={() => {
                            const old = ref.peek()
                            setRef("1")
                            removeSpecial(old)
                        }}
                    >
                        <label label="Remove" />
                    </button>
                </box>
            </box>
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
            <ShortcutRow title="Shortcut to open it" option={own("key", "")} />
            <ShortcutRow title="Shortcut to move a window there" option={own("moveKey", "")} />
            <label
                class="hint"
                visible={isSpecial((s) => !s)}
                halign={Gtk.Align.START}
                label="These are extra shortcuts. The ones in your Hyprland config keep working."
            />
        </box>
    )
}

export default function WorkspacesPage() {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
            <Section title="Look">
                <ChoiceRow
                    title="Show each workspace as"
                    option={bar.workspaceStyle}
                    options={[
                        { id: "preview", label: "Preview" },
                        { id: "numbers", label: "Number" },
                        { id: "dots", label: "Dot" },
                    ]}
                />
            </Section>
            <Section title="Edit one workspace">
                <box spacing={6} homogeneous>
                    {Array.from({ length: 10 }, (_, i) => (
                        <Chip id={String(i + 1)} />
                    ))}
                </box>
                <label class="settings-title" label="Magic workspaces" halign={Gtk.Align.START} />
                <Flow items={bar.specialWorkspaces.get((s) => s.map((w) => `special:${w.name}`))} perLine={5}>
                    {(id) => <Chip id={id} />}
                </Flow>
                <AddMagic />
            </Section>
            <Editor />
            <Section title="When there are many">
                <SliderRow title="Fit in the bar" option={bar.maxWorkspaces} min={2} max={12} step={1} />
                <ChoiceRow
                    title="Put the rest"
                    option={bar.overflow}
                    options={[
                        { id: "menu", label: "In a menu" },
                        { id: "rows", label: "In a second row" },
                        { id: "all", label: "In the bar anyway" },
                    ]}
                />
                <SliderRow
                    title="Always show at least"
                    hint="Empty workspaces fill up to this number"
                    option={bar.minWorkspaces}
                    min={1}
                    max={10}
                    step={1}
                />
            </Section>
        </box>
    )
}
