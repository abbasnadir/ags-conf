// The clock on the lock screen when custom CSS changes it. hyprlock draws the usual one, which CSS can't reach, and leaves
// room for this one instead. Like the buttons, it lies above hyprlock, which system/hyprland/shell.lua allows for "ags-lock".
import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { createComputed, createRoot, createState } from "gnim"
import { changesLockClock } from "../../shared/services/look/css/custom-css"
import { giveLive, lockUses } from "../../shared/services/look/css/live-values"
import { locked } from "../../shared/services/windows"
import { clickThrough } from "../../shared/ui/Popup"
import { Clock } from "./Clock"
import { clockPlace, clockRoom, setOwnClock } from "./config"
import { hasLockParts } from "./shown"

/** A margin on one side moves what is centered by half of it. */
const moved = (by: number) => ({ before: Math.max(0, Math.round(2 * by)), after: Math.max(0, Math.round(-2 * by)) })

/** Of a new one each time, because GTK doesn't look at new styles while a window is hidden. */
const heightNow = () =>
    createRoot((dispose) => {
        const window = (
            <Gtk.Window class="lock-clock-window">
                <Clock />
            </Gtk.Window>
        ) as Gtk.Window
        const [, height] = window.child!.measure(Gtk.Orientation.VERTICAL, -1)
        window.destroy()
        dispose()
        return height
    })

setOwnClock(() => (changesLockClock.peek() ? heightNow() : null))

export function LockClock({ monitor }: { monitor: Gdk.Monitor }) {
    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
    const isHere = hasLockParts(monitor)
    const [shown, setShown] = createState(false)
    // Worked out anew each time, because the options of the lock screen move it.
    const place = createComputed(() => {
        const room = clockRoom()
        if (!locked() || !room) return { x: moved(0), y: moved(0) }
        const { width, height } = monitor.get_geometry()
        const { x, y } = clockPlace(height, room)
        return { x: moved(x * width), y: moved(y) }
    })
    return (
        <window
            visible={createComputed(() => isHere() && clockRoom() !== null)}
            name={`lock-clock-${monitor.get_connector()}`}
            namespace="ags-lock"
            class="lock-clock-window"
            application={app}
            gdkmonitor={monitor}
            layer={Astal.Layer.OVERLAY}
            exclusivity={Astal.Exclusivity.IGNORE}
            keymode={Astal.Keymode.NONE}
            anchor={TOP | BOTTOM | LEFT | RIGHT}
            $={(self) => {
                clickThrough(self)
                giveLive(self, lockUses)
            }}
            // Styles only move from one frame to the next one.
            onMap={() => void setTimeout(() => setShown(true), 30)}
            onUnmap={() => setShown(false)}
        >
            <box class={shown((on) => `lock-rise ${on ? "shown" : ""}`)}>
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
                    <Clock />
                </box>
            </box>
        </window>
    ) as Gtk.Window
}
