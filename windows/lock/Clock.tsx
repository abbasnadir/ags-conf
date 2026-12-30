// Time, date and text, as the login screen shows them. The lock screen has them too when a style changes them, see LockClock.tsx.
// The parts for a clock with hands can't be seen until custom CSS gives them a size and a color.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { Accessor, createComputed, createState, onCleanup } from "gnim"
import { shortTime } from "../../shared/settings/clock"
import { settings } from "../../shared/settings/options"

const { lock } = settings
const { CENTER, FILL } = Gtk.Align

/** `time` is what it says. A style can hide that and draw hands instead. */
export function Dial({ time, visible = true }: { time: string | Accessor<string>; visible?: boolean | Accessor<boolean> }) {
    const part = (name: string) => <box $type="overlay" class={name} halign={CENTER} valign={CENTER} />
    return (
        <overlay
            class="lock-dial"
            halign={CENTER}
            visible={visible}
            $={(self) => {
                // The time gives it its size.
                const label = (<label class="lock-time" label={time} justify={Gtk.Justification.CENTER} halign={CENTER} valign={CENTER} />) as Gtk.Widget
                self.add_overlay(label)
                self.set_measure_overlay(label, true)
            }}
        >
            <box class="lock-marks" halign={FILL} valign={FILL} />
            {part("lock-hour")}
            {part("lock-minute")}
            {part("lock-second")}
            {part("lock-cap")}
        </overlay>
    ) as Gtk.Widget
}

export function Clock() {
    const [now, setNow] = createState(GLib.DateTime.new_now_local())
    // Seconds count too, for a date format or text that has them.
    let timer = 0
    const stop = () => {
        if (timer) GLib.source_remove(timer)
        timer = 0
    }
    const start = () => {
        stop()
        setNow(GLib.DateTime.new_now_local())
        timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => (setNow(GLib.DateTime.new_now_local()), GLib.SOURCE_CONTINUE))
    }
    onCleanup(stop)
    const time = createComputed(() => {
        const format = shortTime().replace(" %p", "")
        return now().format(lock.clockStyle() === "stacked" ? format.replace("%-I", "%I").replace(":", "\n") : format) ?? ""
    })
    const date = createComputed(() => (lock.date() && now().format(lock.date())) || "")
    return (
        <box class="lock-clock" orientation={Gtk.Orientation.VERTICAL} halign={CENTER} onMap={start} onUnmap={stop}>
            <Dial time={time} visible={lock.clock.get} />
            <label class="lock-date" label={date} visible={date((d) => d !== "")} />
            <label class="lock-text" label={lock.text.get} visible={lock.text.get((t) => t !== "")} justify={Gtk.Justification.CENTER} wrap />
        </box>
    ) as Gtk.Widget
}
