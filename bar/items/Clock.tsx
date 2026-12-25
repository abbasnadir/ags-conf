// Time and date. A click opens the calendar.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createComputed, createState, onCleanup } from "gnim"
import { togglePopup } from "../../shared/services/popups"
import { clock, formatNow } from "../../shared/settings/clock"

export function Clock() {
    const [time, setTime] = createState("")
    const [date, setDate] = createState("")
    const [tooltip, setTooltip] = createState("")
    const tick = () => {
        setTime(formatNow(clock.time.peek()) ?? "")
        setDate(formatNow(clock.date.peek()) ?? "")
        setTooltip(formatNow("%A, %d %B %Y") ?? "")
    }
    tick()
    onCleanup(clock.time.get.subscribe(tick))
    onCleanup(clock.date.get.subscribe(tick))
    const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => (tick(), GLib.SOURCE_CONTINUE))
    onCleanup(() => GLib.source_remove(id))

    const layout = clock.layout.get
    const dateLabel = (first: boolean) => (
        <label
            class="clock-date"
            label={date}
            visible={createComputed(() => date() !== "" && (layout() === "before") === first)}
        />
    )

    return (
        <button
            class="bar-group clock"
            tooltipText={tooltip}
            onClicked={() => togglePopup("sidebar", "calendar")}
        >
            <box
                orientation={layout((l) => (l === "below" ? Gtk.Orientation.VERTICAL : Gtk.Orientation.HORIZONTAL))}
                spacing={layout((l) => (l === "below" ? 0 : 8))}
                valign={Gtk.Align.CENTER}
            >
                {dateLabel(true)}
                <label class="clock-time" label={time} visible={time((t) => t !== "")} />
                {dateLabel(false)}
            </box>
        </button>
    )
}
