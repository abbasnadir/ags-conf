// The battery in the status icons.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed } from "gnim"
import { batteryColor, batteryIcon, batteryPercent, colorIcon } from "../../../shared/services/devices/battery"
import { settings } from "../../../shared/settings/options"
import { Icon } from "../../../shared/ui/Icon"
import { batteryLineCss } from "../../../shared/services/look/css/charge"

/** Icon, percentage and the charge line under them. */
export function Battery({ visible, percent }: { visible: Accessor<boolean>; percent: Accessor<boolean> }) {
    const line = createComputed(() => settings.battery.underline() && batteryColor() !== "")
    const color = createComputed(() => (colorIcon() ? batteryColor() : ""))
    return (
        <overlay visible={visible}>
            <box
                spacing={3}
                class={color((c) => `battery-indicator ${c ? "colored" : ""}`)}
                css={color((c) => (c ? `color: ${c};` : ""))}
            >
                <Icon name={batteryIcon} size={18} />
                <label visible={percent} label={batteryPercent((p) => `${Math.round(p * 100)}%`)} />
            </box>
            <box
                $type="overlay"
                class="battery-line"
                css={batteryLineCss}
                valign={Gtk.Align.END}
                canTarget={false}
                visible={line}
            />
        </overlay>
    )
}
