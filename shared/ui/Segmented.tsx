// A row of choices where one is picked.
import { Gtk } from "ags/gtk4"
import { Accessor } from "gnim"
import { Icon } from "./Icon"

/** Material-style segmented button group. */
export function Segmented<T extends string>({
    options,
    value,
    onSelect,
    sensitive,
}: {
    options: { id: T; label: string; icon?: string }[]
    value: Accessor<T>
    onSelect: (id: T) => void
    sensitive?: Accessor<boolean> | boolean
}) {
    return (
        <box class="segmented" homogeneous sensitive={sensitive ?? true}>
            {options.map((o) => (
                <button class={value((v) => `segment ${v === o.id ? "active" : ""}`)} onClicked={() => onSelect(o.id)}>
                    <box spacing={4} halign={Gtk.Align.CENTER}>
                        {o.icon && <Icon name={o.icon} size={16} fill={value((v) => v === o.id)} />}
                        <label label={o.label} />
                    </box>
                </button>
            ))}
        </box>
    )
}
