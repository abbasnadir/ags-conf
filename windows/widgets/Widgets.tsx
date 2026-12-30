// The widgets of custom CSS: on the desktop above the wallpaper, and on the lock screen above hyprlock, which
// system/shell.lua allows for "ags-lock". The mouse goes through them.
import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState, For, removeChild } from "gnim"
import { StyleWidget as Definition, WidgetPlace } from "../../shared/lib/css-widgets"
import { widgets } from "../../shared/services/look/custom-css"
import { locked } from "../../shared/services/windows"
import { perMonitor } from "../../shared/ui/per-monitor"
import { clickThrough } from "../../shared/ui/Popup"
import { alignOf, StyleWidget } from "../../shared/ui/StyleWidget"
import { clockPlace } from "../lock/config"
import { hasLockParts } from "../lock/LockBar"

/** By itself, an overlay only lets go of its main child, and everything on top of it would stay. */
const letGo = (overlay: Gtk.Overlay) =>
    void Object.assign(overlay, { [removeChild]: (child: Gtk.Widget) => overlay.remove_overlay(child) })

/** A margin on one side moves what is centered by half of it. */
const moved = (by: number) => ({ before: Math.max(0, Math.round(2 * by)), after: Math.max(0, Math.round(-2 * by)) })

function Placed({ widget, where, monitor }: { widget: Definition; where: WidgetPlace; monitor: Gdk.Monitor }) {
    const { at } = widget
    if (at !== "clock" || where === "desktop") {
        const sides = at === "clock" ? [] : at
        return (
            <box hexpand vexpand halign={alignOf(sides, "left", "right")} valign={alignOf(sides, "top", "bottom")}>
                <StyleWidget widget={widget} where={where} />
            </box>
        )
    }
    // Worked out anew each time, because the options of the lock screen move it.
    const place = createComputed(() => {
        locked()
        const { width, height } = monitor.get_geometry()
        const { x, y } = clockPlace(height)
        return { x: moved(x * width), y: moved(y) }
    })
    return (
        <box
            hexpand
            vexpand
            halign={Gtk.Align.CENTER}
            valign={Gtk.Align.CENTER}
            marginStart={place((p) => p.x.before)}
            marginEnd={place((p) => p.x.after)}
            marginTop={place((p) => p.y.before)}
            marginBottom={place((p) => p.y.after)}
        >
            <StyleWidget widget={widget} where={where} />
        </box>
    )
}

function WidgetWindow({ monitor, where, allowed }: { monitor: Gdk.Monitor; where: WidgetPlace; allowed: Accessor<boolean> }) {
    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
    const isLock = where === "lock-screen"
    const screen = monitor.get_connector() ?? ""
    // The same widget in two styles is there once.
    const mine = widgets((all) => [...new Set(all.filter((w) => w.on.includes(where) && (!w.screen || w.screen === screen)).map((w) => JSON.stringify(w)))])
    const [shown, setShown] = createState(false)
    return (
        <window
            visible={createComputed(() => allowed() && mine().length > 0)}
            name={`widgets-${where}-${screen}`}
            namespace={isLock ? "ags-lock" : "ags-widgets"}
            class="widgets-window"
            application={app}
            gdkmonitor={monitor}
            layer={isLock ? Astal.Layer.OVERLAY : Astal.Layer.BOTTOM}
            exclusivity={isLock ? Astal.Exclusivity.IGNORE : Astal.Exclusivity.NORMAL}
            keymode={Astal.Keymode.NONE}
            anchor={TOP | BOTTOM | LEFT | RIGHT}
            $={clickThrough}
            // Styles only move from one frame to the next one.
            onMap={() => void setTimeout(() => setShown(true), 30)}
            onUnmap={() => setShown(false)}
        >
            <overlay class={isLock ? shown((on) => `lock-rise ${on ? "shown" : ""}`) : ""} $={letGo}>
                <box hexpand vexpand />
                <For each={mine}>
                    {(json: string) => (
                        <box $type="overlay" canTarget={false}>
                            <Placed widget={JSON.parse(json)} where={where} monitor={monitor} />
                        </box>
                    )}
                </For>
            </overlay>
        </window>
    ) as Gtk.Window
}

export default function Widgets() {
    const always = createComputed(() => true)
    perMonitor((monitor) => [
        WidgetWindow({ monitor, where: "desktop", allowed: always }),
        WidgetWindow({ monitor, where: "lock-screen", allowed: hasLockParts(monitor) }),
    ])
}
