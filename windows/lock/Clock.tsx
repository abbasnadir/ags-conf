// Time, date and text, as the login screen shows them. The lock screen has them too when a style changes them, see LockClock.tsx.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createComputed, createState, onCleanup } from "gnim"
import { localNow } from "../../shared/lib/util"
import { shortTime } from "../../shared/settings/clock"
import { settings } from "../../shared/settings/options"
import { Dial } from "../../shared/ui/Dial"

const { lock } = settings
const { CENTER } = Gtk.Align

export function Clock() {
    const [now, setNow] = createState(localNow())
    // Seconds count too, for a date format or text that has them.
    let timer = 0
    const stop = () => {
        if (timer) GLib.source_remove(timer)
        timer = 0
    }
    const start = () => {
        stop()
        setNow(localNow())
        timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => (setNow(localNow()), GLib.SOURCE_CONTINUE))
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
