// Small picture of the bars. Items are dragged to where they should be.
import { Gtk } from "ags/gtk4"
import { For } from "gnim"
import { Edge, MODULE_INFO, MODULES, slotModules } from "../../../../shared/settings/bar"
import { BarModule } from "../../../../shared/settings/bar-layouts"
import { Icon } from "../../../../shared/ui/Icon"
import { goTo } from "../../nav"
import { draggable, dropList } from "../../rows/drag"
import { Block } from "../../rows/layout"
import { edgeName, modules, place, SLOT_LABELS, slotAt, slotOf } from "./items"

const KIND = "bar"

function Chip({ id }: { id: BarModule }) {
    return (
        <button
            class="layout-chip"
            tooltipText="Drag to move, click to customize"
            onClicked={() => goTo(`bar/${id}`)}
            $={(self) => draggable(self, KIND, id)}
        >
            <box spacing={6}>
                <Icon name="drag_indicator" size={14} class="dim" />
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
                    let list: Gtk.Box
                    return (
                        <box
                            class="layout-slot"
                            orientation={Gtk.Orientation.VERTICAL}
                            spacing={4}
                            hexpand
                            $={(self) => dropList(self, list, KIND, (id, before) => place(id as BarModule, slotAt(edge, i), before))}
                        >
                            <label class="hint" label={label} halign={Gtk.Align.START} />
                            <box orientation={Gtk.Orientation.VERTICAL} spacing={4} $={(self) => (list = self)}>
                                <For each={modules.get((l) => slotModules(l, slotAt(edge, i)))}>{(id: BarModule) => <Chip id={id} />}</For>
                            </box>
                        </box>
                    )
                })}
            </box>
        </Block>
    )
}

export function HiddenItems() {
    const hidden = modules.get((l) => MODULES.filter((m) => !slotOf(l, m)))
    let list: Gtk.Box
    return (
        <Block title="Hidden">
            <box
                class="layout-slot hidden-items"
                orientation={Gtk.Orientation.VERTICAL}
                spacing={4}
                $={(self) => dropList(self, list, KIND, (id) => place(id as BarModule))}
            >
                <label class="hint" label="Drag items here to hide them" halign={Gtk.Align.START} />
                <box spacing={6} $={(self) => (list = self)}>
                    <For each={hidden}>{(id) => <Chip id={id} />}</For>
                </box>
            </box>
        </Block>
    )
}
