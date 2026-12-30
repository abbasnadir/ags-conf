// Row to pick an icon.
import { Gtk } from "ags/gtk4"
import { Option } from "../../../shared/settings/store"
import { Icon } from "../../../shared/ui/Icon"
import { TextField } from "./controls"
import { Disclosure } from "./layout"

export function IconRow({
    title,
    option,
    icons,
    allowNone = false,
}: {
    title: string
    option: Option<string>
    icons: string[]
    allowNone?: boolean
}) {
    const cell = (icon: string) => (
        <button
            class={option.get((v) => `icon-choice ${v === icon ? "active" : ""}`)}
            tooltipText={icon || "No icon"}
            onClicked={() => option.set(icon)}
        >
            <Icon name={icon || "block"} size={18} />
        </button>
    )
    return (
        <Disclosure title={title} end={(<Icon name={option.get((v) => v || "block")} size={20} />) as JSX.Element}>
            <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} minChildrenPerLine={12} maxChildrenPerLine={12} columnSpacing={4} rowSpacing={4}>
                {[...(allowNone ? [""] : []), ...icons].map(cell)}
            </Gtk.FlowBox>
            <box spacing={12}>
                <label class="hint" label="You can also enter any name from fonts.google.com/icons." hexpand halign={Gtk.Align.START} />
                <TextField
                    option={option}
                    width={18}
                    placeholder="Icon name"
                    parse={(text) => {
                        const name = text.trim().toLowerCase().replace(/\s+/g, "_")
                        return /^\w*$/.test(name) && (name || allowNone) ? name : null
                    }}
                />
            </box>
        </Disclosure>
    )
}
