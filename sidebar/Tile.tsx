// Wide button with a title, a state and an arrow to its page.
import { Gtk } from "ags/gtk4"
import { Accessor } from "gnim"
import { Icon } from "../shared/ui/Icon"

export type MaybeAcc<T> = T | Accessor<T>

export function Tile({
    name,
    icon,
    title,
    subtitle,
    active,
    onToggle,
    onExpand,
}: {
    /** Extra class, to style a single tile */
    name: string
    icon: MaybeAcc<string>
    title: string
    subtitle: MaybeAcc<string>
    active: Accessor<boolean>
    onToggle: () => void
    onExpand?: () => void
}) {
    return (
        <box class={active((a) => `tile ${name} ${a ? "active" : ""}`)} hexpand>
            <button class="tile-main" hexpand onClicked={onToggle}>
                <box spacing={10}>
                    <Icon name={icon} size={20} class="tile-icon" fill={active} />
                    <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER}>
                        <label class="tile-title" label={title} halign={Gtk.Align.START} />
                        <label
                            class="tile-subtitle"
                            label={subtitle}
                            halign={Gtk.Align.START}
                            ellipsize={3}
                            maxWidthChars={14}
                        />
                    </box>
                </box>
            </button>
            {onExpand && <box class="tile-divider" />}
            {onExpand && (
                <button class="tile-expand" onClicked={onExpand} tooltipText="More">
                    <Icon name="chevron_right" size={20} />
                </button>
            )}
        </box>
    )
}
