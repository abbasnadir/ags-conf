// Time and date. A click opens the calendar.
import GLib from "gi://GLib"
import { createState, onCleanup } from "gnim"
import { togglePopup } from "../../shared/services/popups"
import { itemOption } from "../../shared/settings/bar"

export function Clock() {
    const timeFormat = itemOption("clock", "time", "%H:%M")
    const dateFormat = itemOption("clock", "date", "%a %d %b")
    const [time, setTime] = createState("")
    const [date, setDate] = createState("")
    const [tooltip, setTooltip] = createState("")
    const tick = () => {
        const t = GLib.DateTime.new_now_local()
        setTime((t.format(timeFormat.peek()) ?? "").trim())
        setDate((t.format(dateFormat.peek()) ?? "").trim())
        setTooltip(t.format("%A, %d %B %Y") ?? "")
    }
    tick()
    onCleanup(timeFormat.get.subscribe(tick))
    onCleanup(dateFormat.get.subscribe(tick))
    const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => (tick(), GLib.SOURCE_CONTINUE))
    onCleanup(() => GLib.source_remove(id))

    return (
        <button
            class="bar-group clock"
            tooltipText={tooltip}
            onClicked={() => togglePopup("sidebar", "calendar")}
        >
            <box spacing={8}>
                <label class="clock-time" label={time} />
                <label class="clock-date" label={date} visible={date((d) => d !== "")} />
            </box>
        </button>
    )
}
