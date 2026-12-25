// Rows to sort parts by dragging, and to turn them on and off.
import { Gtk } from "ags/gtk4"
import { For, createComputed } from "gnim"
import { Part } from "../../../shared/settings/sidebar-parts"
import { Option } from "../../../shared/settings/store"
import { Icon } from "../../../shared/ui/Icon"
import { draggable, dropList, moved } from "./drag"
import { Block } from "./layout"

/** Switches for a setting that lists what is shown, in order. Dragging a row moves it. */
export function OrderRows({ option, parts }: { option: Option<string[]>; parts: Part[] }) {
    const info = (id: string) => parts.find((p) => p.id === id)!
    const known = option.get((ids) => ids.filter((id) => parts.some((p) => p.id === id)))
    const rows = known((ids) => [...ids, ...parts.map((p) => p.id).filter((id) => !ids.includes(id))])
    const kind = parts.map((p) => p.id).join()
    return (
        <box
            class="order-rows"
            orientation={Gtk.Orientation.VERTICAL}
            spacing={4}
            $={(self) => dropList(self, self, kind, (id, before) => option.set(moved(known.peek(), id, before)))}
        >
            <For each={rows}>
                {(id: string) => (
                    <box class="order-row" spacing={10} $={(self) => draggable(self, kind, id)}>
                        <Icon name="drag_indicator" size={18} class="dim" />
                        <Icon name={info(id).icon} size={18} class={"dim"} />
                        <label label={info(id).label} hexpand halign={Gtk.Align.START} />
                        <switch
                            valign={Gtk.Align.CENTER}
                            active={known((ids) => ids.includes(id))}
                            onNotifyActive={(self) => {
                                const ids = known.peek()
                                if (self.active === ids.includes(id)) return
                                option.set(self.active ? [...ids, id] : ids.filter((x) => x !== id))
                            }}
                        />
                    </box>
                )}
            </For>
        </box>
    )
}

/** Chips to turn parts on and off; the option holds the ones that are off. */
export function PartsRow({
    title,
    hint,
    option,
    parts,
}: {
    title: string
    hint?: string
    option: Option<string[]>
    parts: { id: string; label: string }[]
}) {
    const toggle = (id: string) => {
        const off = option.peek()
        option.set(off.includes(id) ? off.filter((x) => x !== id) : [...off, id])
    }
    return (
        <Block title={title} hint={hint}>
            <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} maxChildrenPerLine={6} columnSpacing={6} rowSpacing={6}>
                {parts.map((p) => {
                    const on = createComputed(() => !option().includes(p.id))
                    return (
                        <button class={on((o) => `chip ${o ? "active" : ""}`)} onClicked={() => toggle(p.id)}>
                            <label label={p.label} />
                        </button>
                    )
                })}
            </Gtk.FlowBox>
        </Block>
    )
}
