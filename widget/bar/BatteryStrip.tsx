import app from "ags/gtk4/app"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import { createComputed } from "gnim"
import Cairo from "cairo"
import { settings } from "../../lib/settings"
import { batteryPercent, batteryCharging, batteryPresent } from "../../services/status"

export function clickThrough(win: Gtk.Window) {
    const apply = () => win.get_surface()?.set_input_region(new Cairo.Region())
    win.connect("realize", apply)
    win.connect("map", apply)
    apply()
}

/**
 * The old full-width battery glow, now living *behind* the bar on the bottom layer.
 * The translucent bar lets the fill show through. Click-through.
 */
export default function BatteryStrip({ gdkmonitor }: { gdkmonitor: Gdk.Monitor }) {
    const { TOP, LEFT, RIGHT } = Astal.WindowAnchor
    const width = gdkmonitor.get_geometry().width

    const fill = createComputed(() => Math.round(width * Math.max(0, Math.min(1, batteryPercent()))))
    const classes = createComputed(() => {
        const p = batteryPercent()
        const state = batteryCharging() ? "charging" : p < 0.15 ? "critical" : p < 0.3 ? "low" : "normal"
        return `battery-fill ${state}`
    })

    return (
        <window
            visible={createComputed(() => settings.batteryStrip.enabled() && batteryPresent())}
            name={`battery-strip-${gdkmonitor.get_connector()}`}
            namespace="ags-battery-strip"
            class="battery-strip-window"
            gdkmonitor={gdkmonitor}
            application={app}
            layer={Astal.Layer.BOTTOM}
            exclusivity={Astal.Exclusivity.IGNORE}
            keymode={Astal.Keymode.NONE}
            canFocus={false}
            anchor={TOP | LEFT | RIGHT}
            $={clickThrough}
        >
            <box class="battery-strip" heightRequest={settings.bar.height.get}>
                <box class={classes} widthRequest={fill} halign={Gtk.Align.START}>
                    <box class="battery-edge" hexpand halign={Gtk.Align.END} />
                </box>
                <box class="battery-rest" hexpand />
            </box>
        </window>
    )
}
