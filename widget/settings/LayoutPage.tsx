import { Gtk } from "ags/gtk4"
import { For, createComputed, createState } from "gnim"
import { BAR_LAYOUTS, BAR_SLOTS, BarLayout, BarModule, BarSlot, settings } from "../../lib/settings"
import { Icon } from "../../lib/icons"
import { Edge, MODULES, MODULE_INFO, slotModules } from "../bar/layout"
import { ChoiceRow, Section, SliderRow, SwitchRow } from "./common"

const { modules } = settings.bar
const [selected, setSelected] = createState<BarModule | null>(null)

export const clearSelection = () => setSelected(null)

function slotOf(layout: BarLayout, id: BarModule): BarSlot | undefined {
    return BAR_SLOTS.find((s) => slotModules(layout, s).includes(id))
}

/** Move a module to a slot (undefined = hidden), at `index` or the end. */
function place(id: BarModule, slot?: BarSlot, index?: number) {
    const next: BarLayout = {}
    for (const s of BAR_SLOTS) next[s] = slotModules(modules.peek(), s).filter((m) => m !== id)
    if (slot) next[slot]!.splice(index ?? next[slot]!.length, 0, id)
    modules.set(next)
}

function shift(id: BarModule, delta: number) {
    const slot = slotOf(modules.peek(), id)
    if (!slot) return
    const list = slotModules(modules.peek(), slot)
    const to = list.indexOf(id) + delta
    if (to >= 0 && to < list.length) place(id, slot, to)
}

function Chip({ id }: { id: BarModule }) {
    return (
        <button
            class={selected((s) => `layout-chip ${s === id ? "active" : ""}`)}
            onClicked={() => setSelected(selected.peek() === id ? null : id)}
        >
            <box spacing={6}>
                <Icon name={MODULE_INFO[id].icon} size={16} />
                <label label={MODULE_INFO[id].label} />
            </box>
        </button>
    )
}

function Slot({ slot, label }: { slot: BarSlot; label: string }) {
    const list = modules.get((l) => slotModules(l, slot))
    const canPlace = createComputed(() => {
        const id = selected()
        return id !== null && !list().includes(id)
    })
    return (
        <box class="layout-slot" orientation={Gtk.Orientation.VERTICAL} spacing={4} hexpand>
            <label class="hint" label={label} halign={Gtk.Align.START} />
            <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                <For each={list}>{(id) => <Chip id={id} />}</For>
            </box>
            <button class="layout-place" visible={canPlace} onClicked={() => place(selected.peek()!, slot)}>
                <box spacing={4} halign={Gtk.Align.CENTER}>
                    <Icon name="add" size={16} />
                    <label label="Move here" />
                </box>
            </button>
        </box>
    )
}

function BarCard({ edge }: { edge: Edge }) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={6}>
            <label class="settings-title" label={edge === "top" ? "Top bar" : "Bottom bar"} halign={Gtk.Align.START} />
            <box spacing={8} homogeneous>
                <Slot slot={`${edge}-left`} label="Left" />
                <Slot slot={`${edge}-center`} label="Center" />
                <Slot slot={`${edge}-right`} label="Right" />
            </box>
        </box>
    )
}

function SelectionTools() {
    const placed = createComputed(() => {
        const id = selected()
        return id !== null && slotOf(modules(), id) !== undefined
    })
    const withSelected = (fn: (id: BarModule) => void) => () => {
        const id = selected.peek()
        if (id) fn(id)
    }
    return (
        <box spacing={6}>
            <label
                class="hint"
                hexpand
                halign={Gtk.Align.START}
                label={selected((s) =>
                    s ? `${MODULE_INFO[s].label}: choose where it goes` : "Click an item, then choose where it goes",
                )}
            />
            <button class="icon-button small" tooltipText="Earlier" sensitive={placed} onClicked={withSelected((id) => shift(id, -1))}>
                <Icon name="arrow_upward" size={18} />
            </button>
            <button class="icon-button small" tooltipText="Later" sensitive={placed} onClicked={withSelected((id) => shift(id, 1))}>
                <Icon name="arrow_downward" size={18} />
            </button>
            <button class="pill-button" sensitive={placed} onClicked={withSelected((id) => place(id))}>
                <label label="Hide" />
            </button>
        </box>
    )
}

export default function LayoutPage() {
    const hidden = modules.get((l) => MODULES.filter((m) => !slotOf(l, m)))
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
            <Section title="Start from">
                <box spacing={8} homogeneous>
                    {BAR_LAYOUTS.map((l) => (
                        <button
                            class={modules.get(
                                (cur) =>
                                    `preset-card ${BAR_SLOTS.every((s) => slotModules(cur, s).join() === slotModules(l.layout, s).join()) ? "active" : ""}`,
                            )}
                            onClicked={() => modules.set(l.layout)}
                        >
                            <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                                <Icon name={l.icon} size={22} />
                                <label label={l.label} />
                            </box>
                        </button>
                    ))}
                </box>
            </Section>
            <Section title="Bar items">
                <SelectionTools />
                <BarCard edge="top" />
                <BarCard edge="bottom" />
                <box orientation={Gtk.Orientation.VERTICAL} spacing={6} visible={hidden((h) => h.length > 0)}>
                    <label class="settings-title" label="Hidden" halign={Gtk.Align.START} />
                    <Gtk.FlowBox
                        selectionMode={Gtk.SelectionMode.NONE}
                        maxChildrenPerLine={4}
                        columnSpacing={6}
                        rowSpacing={6}
                    >
                        <For each={hidden}>{(id) => <Chip id={id} />}</For>
                    </Gtk.FlowBox>
                </box>
            </Section>
            <Section title="Bar style">
                <ChoiceRow
                    title="Shape"
                    option={settings.bar.style}
                    options={[
                        { id: "full", label: "Full width" },
                        { id: "floating", label: "Floating" },
                        { id: "islands", label: "Islands" },
                    ]}
                />
                <SliderRow title="Height" option={settings.bar.height} min={42} max={64} step={1} format={(v) => `${v} px`} />
                <SliderRow
                    title="Window title length"
                    hint="When the window title is shown"
                    option={settings.bar.titleLength}
                    min={10}
                    max={80}
                    step={1}
                />
                <SwitchRow title="Fold tray icons" hint="Hide them behind an arrow" option={settings.bar.collapseTray} />
                <SwitchRow
                    title="Fewer status icons"
                    hint="Show Bluetooth only when connected and sound only when muted"
                    option={settings.bar.compactStatus}
                />
                <SwitchRow title="Rounded screen corners" option={settings.corners.enabled} />
            </Section>
        </box>
    )
}
