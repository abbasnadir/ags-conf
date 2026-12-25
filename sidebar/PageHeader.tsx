// Title and back button of a page.
import { Gtk } from "ags/gtk4"
import { Icon } from "../shared/ui/Icon"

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
