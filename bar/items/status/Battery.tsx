// The battery in the status icons.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed } from "gnim"
import { batteryColor, batteryIcon, batteryPercent } from "../../../shared/services/devices/battery"
import { settings } from "../../../shared/settings/options"
import { Icon } from "../../../shared/ui/Icon"
import { batteryLineCss } from "../../../shared/services/look/charge"

/** Icon, percentage and the charge line under them. */
export function Battery({ visible, percent }: { visible: Accessor<boolean>; percent: Accessor<boolean> }) {
    const line = createComputed(() => settings.battery.underline() && batteryColor() !== "")
    const tint = batteryColor((c) => (c ? `color: ${c};` : ""))
    return (
        <overlay visible={visible}>
            <box spacing={3} class="battery-indicator">
                <box css={tint}>
                    <Icon name={batteryIcon} size={18} />
                </box>
                <label visible={percent} css={tint} label={batteryPercent((p) => `${Math.round(p * 100)}%`)} />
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
