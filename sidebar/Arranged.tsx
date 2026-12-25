// Shows parts in the order picked in Customize.
import { Gtk } from "ags/gtk4"
import { For } from "gnim"
import { Option } from "../shared/settings/store"

/** Builds the parts of a list setting, in order. Unknown names are skipped. */
export function Arranged({ option, parts, spacing = 6, vertical = false, ...props }: {
    option: Option<string[]>
    parts: Record<string, () => JSX.Element>
    spacing?: number
    vertical?: boolean
    homogeneous?: boolean
    vexpand?: boolean
    class?: string
}) {
    return (
        <box
            spacing={spacing}
            orientation={vertical ? Gtk.Orientation.VERTICAL : Gtk.Orientation.HORIZONTAL}
            visible={option.get((ids) => ids.some((id) => id in parts))}
            {...props}
        >
            <For each={option.get((ids) => ids.filter((id) => id in parts))}>{(id: string) => parts[id]()}</For>
        </box>
    )
}
