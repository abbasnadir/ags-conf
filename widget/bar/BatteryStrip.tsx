import app from "ags/gtk4/app"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import { createComputed } from "gnim"
import Cairo from "cairo"
import { settings } from "../../lib/settings"
import { BARS, hasBar } from "./layout"
import { batteryPercent, batteryCharging, batteryLevel, batteryPresent } from "../../services/status"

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
    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
    const width = gdkmonitor.get_geometry().width
    // Sits behind the top bar, or behind the bottom one if that's the only bar.
    const edge = hasBar("top")((top) => (top ? "top" : "bottom"))

    const fill = createComputed(() => Math.round(width * Math.max(0, Math.min(1, batteryPercent()))))
    const classes = createComputed(() => {
        return `battery-strip ${batteryLevel()} ${batteryCharging() ? "charging" : ""}`
    })

    return (
        <window
            visible={createComputed(
                () =>
                    settings.batteryStrip.enabled() &&
                    batteryPresent() &&
                    BARS[edge()].style() === "full" &&
                    batteryLevel() !== "full",
            )}
            name={`battery-strip-${gdkmonitor.get_connector()}`}
            namespace="ags-battery-strip"
            class="battery-strip-window"
            gdkmonitor={gdkmonitor}
            application={app}
            layer={Astal.Layer.BOTTOM}
            exclusivity={Astal.Exclusivity.IGNORE}
            keymode={Astal.Keymode.NONE}
            canFocus={false}
            anchor={edge((e) => (e === "top" ? TOP : BOTTOM) | LEFT | RIGHT)}
            $={clickThrough}
        >
            <box class={classes} heightRequest={createComputed(() => BARS[edge()].height())}>
                <box class="battery-fill" widthRequest={fill} hexpand={false}>
                    <box class="battery-edge" hexpand halign={Gtk.Align.END} />
                </box>
                <box class="battery-rest" hexpand />
            </box>
        </window>
    )
}
