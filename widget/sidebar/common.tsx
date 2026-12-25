import { Gtk } from "ags/gtk4"
import { Accessor } from "gnim"
import { Icon } from "../../shared/ui/Icon"

type MaybeAcc<T> = T | Accessor<T>

export function Tile({
    icon,
    title,
    subtitle,
    active,
    onToggle,
    onExpand,
}: {
    icon: MaybeAcc<string>
    title: string
    subtitle: MaybeAcc<string>
    active: Accessor<boolean>
    onToggle: () => void
    onExpand?: () => void
}) {
    return (
        <box class={active((a) => `tile ${a ? "active" : ""}`)} hexpand>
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
            {onExpand && (
                <button class="tile-expand" onClicked={onExpand} tooltipText="More">
                    <Icon name="chevron_right" size={20} />
                </button>
            )}
        </box>
    )
}

export function RoundToggle({
    icon,
    tooltip,
    active,
    onClicked,
}: {
    icon: MaybeAcc<string>
    tooltip: MaybeAcc<string>
    active: Accessor<boolean>
    onClicked: () => void
}) {
    return (
        <button
            class={active((a) => `round-toggle ${a ? "active" : ""}`)}
            tooltipText={tooltip}
            onClicked={onClicked}
            hexpand
        >
            <Icon name={icon} size={20} fill={active} />
        </button>
    )
}

export function PageHeader({ title, onBack, children }: { title: string; onBack: () => void; children?: JSX.Element | JSX.Element[] }) {
    return (
        <box class="page-header" spacing={8}>
            <button class="icon-button" onClicked={onBack} tooltipText="Back">
                <Icon name="arrow_back" size={20} />
            </button>
            <label class="page-title" label={title} hexpand halign={Gtk.Align.START} />
            {children}
        </box>
    )
}

export function SectionLabel({ label }: { label: string }) {
    return <label class="section-label" label={label} halign={Gtk.Align.START} />
}
