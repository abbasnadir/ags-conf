import { Gtk } from "ags/gtk4"
import { For, createComputed, createState } from "gnim"
import { BAR_LAYOUTS, BAR_SLOTS, BarLayout, BarModule, BarSlot, settings } from "../../lib/settings"
import { Icon } from "../../lib/icons"
import { BARS, Edge, MODULES, MODULE_INFO, slotModules } from "../bar/layout"
import { Segmented } from "../sidebar/common"
import { ChoiceRow, Flow, Section, SliderRow, SwitchRow, percent } from "./common"
import ItemOptions from "./ItemOptions"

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
                    s
                        ? `${MODULE_INFO[s].label}: choose where it goes, its options are below`
                        : "Click an item to move it or change its options",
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

type Scope = "both" | Edge
const [scope, setScope] = createState<Scope>("both")

function StyleRows({ of }: { of: Scope }) {
    const shared = { style: settings.bar.style, height: settings.bar.height, opacity: settings.theme.barOpacity }
    const options = of === "both" ? shared : BARS[of]
    const { perEdge } = settings.bar
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={12} visible={scope((s) => s === of)}>
            <ChoiceRow
                title="Shape"
                option={options.style}
                options={[
                    { id: "full", label: "Full width" },
                    { id: "floating", label: "Floating" },
                    { id: "islands", label: "Islands" },
                ]}
            />
            <SliderRow title="Height" option={options.height} min={42} max={64} step={1} format={(v) => `${v} px`} />
            <SliderRow title="Opacity" option={options.opacity} min={0} max={1} step={0.05} format={percent} />
            {of !== "both" && (
                <button
                    class="pill-button"
                    halign={Gtk.Align.START}
                    sensitive={perEdge.get((e) => Object.values(e[of] ?? {}).some((v) => v !== undefined))}
                    onClicked={() => perEdge.set({ ...perEdge.peek(), [of]: {} })}
                >
                    <label label="Same as the shared style" />
                </button>
            )}
        </box>
    )
}

function BarStyle() {
    return (
        <Section title="Bar style">
            <Segmented
                options={[
                    { id: "both", label: "Shared" },
                    { id: "top", label: "Top bar only" },
                    { id: "bottom", label: "Bottom bar only" },
                ]}
                value={scope}
                onSelect={setScope}
            />
            <StyleRows of="both" />
            <StyleRows of="top" />
            <StyleRows of="bottom" />
        </Section>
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
                    <Flow items={hidden} perLine={4}>
                        {(id) => <Chip id={id as BarModule} />}
                    </Flow>
                </box>
            </Section>
            <ItemOptions selected={selected} />
            <BarStyle />
            <Section title="Screen">
                <SwitchRow title="Rounded screen corners" option={settings.corners.enabled} />
            </Section>
        </box>
    )
}
