// Small picture of the bar to arrange its items.
import { Gtk } from "ags/gtk4"
import { For } from "gnim"
import { Edge, MODULE_INFO, slotModules } from "../../../../shared/settings/bar"
import { BarModule, BarSlot } from "../../../../shared/settings/bar-layouts"
import { Icon } from "../../../../shared/ui/Icon"
import { Block, Section } from "../../rows/layout"
import { edgeName, EDGES, modules, place, setSelected, shift, SLOT_LABELS, slotAt, slotOf } from "./items"

export function Chip({ id }: { id: BarModule }) {
    return (
        <button class="layout-chip" tooltipText="Move or customize" onClicked={() => setSelected(id)}>
            <box spacing={6}>
                <Icon name={MODULE_INFO[id].icon} size={16} />
                <label label={MODULE_INFO[id].label} />
            </box>
        </button>
    )
}

export function BarMap({ edge }: { edge: Edge }) {
    return (
        <Block title={edgeName(edge)}>
            <box spacing={8} homogeneous>
                {SLOT_LABELS.map((label, i) => {
                    const list = modules.get((l) => slotModules(l, slotAt(edge, i)))
                    return (
                        <box class="layout-slot" orientation={Gtk.Orientation.VERTICAL} spacing={4} hexpand>
                            <label class="hint" label={label} halign={Gtk.Align.START} />
                            <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                                <For each={list}>{(id) => <Chip id={id} />}</For>
                            </box>
                        </box>
                    )
                })}
            </box>
        </Block>
    )
}

/** Where one item sits: a small map of both bars to click on. */
export function Position({ id }: { id: BarModule }) {
    const slot = modules.get((l) => slotOf(l, id))
    const cell = (target: BarSlot | undefined, label: string) => (
        <button
            class={slot((s) => `slot-choice ${s === target ? "active" : ""}`)}
            onClicked={() => slot.peek() !== target && place(id, target)}
        >
            <label label={label} />
        </button>
    )
    const placed = slot((s) => s !== undefined)
    return (
        <Section title="Position">
            {EDGES.map((edge) => (
                <box class="settings-row" spacing={16}>
                    <label class="settings-title" label={edgeName(edge)} widthChars={11} xalign={0} />
                    <box spacing={6} homogeneous hexpand>
                        {SLOT_LABELS.map((label, i) => cell(slotAt(edge, i), label))}
                    </box>
                </box>
            ))}
            <box class="settings-row" spacing={6}>
                <label class="settings-title" label="Order" hexpand halign={Gtk.Align.START} />
                <button class="pill-button" sensitive={placed} onClicked={() => shift(id, -1)}>
                    <label label="Earlier" />
                </button>
                <button class="pill-button" sensitive={placed} onClicked={() => shift(id, 1)}>
                    <label label="Later" />
                </button>
                <button class="pill-button" sensitive={placed} onClicked={() => place(id)}>
                    <label label="Hide" />
                </button>
            </box>
        </Section>
    )
}
