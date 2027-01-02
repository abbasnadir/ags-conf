// Buttons at the end of a row.
import { Gtk } from "ags/gtk4"
import { Accessor } from "gnim"
import { Icon } from "../../../shared/ui/Icon"
import { Visible } from "./layout"

type Button = { sensitive?: Visible; visible?: Visible; onClicked: () => void }

export const PillButton = ({ label, primary = false, sensitive = true, visible = true, onClicked }: Button & { label: string | Accessor<string>; primary?: boolean }) =>
    (
        <button class={`pill-button ${primary ? "primary" : ""}`} valign={Gtk.Align.CENTER} sensitive={sensitive} visible={visible} onClicked={onClicked}>
            <label label={label} />
        </button>
    ) as JSX.Element

export const SmallButton = ({ icon, tip, sensitive = true, visible = true, onClicked }: Button & { icon: string; tip: string }) =>
    (
        <button class="icon-button small" tooltipText={tip} sensitive={sensitive} visible={visible} valign={Gtk.Align.CENTER} onClicked={onClicked}>
            <Icon name={icon} size={18} />
        </button>
    ) as JSX.Element
