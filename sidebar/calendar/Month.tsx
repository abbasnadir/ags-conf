// The month grid.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { isOnDay, parseDate } from "../../shared/services/desktop/tasks"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { onScroll } from "../../shared/ui/gestures"
import { days, month, resetCalendar, selected, setMonth, setSelected, today, turn } from "./dates"

function Day({ index }: { index: number }) {
    const day = createComputed(() => days()[index])
    const tasks = createComputed(() => settings.todo().filter((t) => !t.done && isOnDay(t, day())).length)
    const cls = createComputed(() => {
        const d = day()
        return [
            "calendar-day",
            d.slice(0, 7) !== month().slice(0, 7) ? "other-month" : "",
            d === today() ? "today" : "",
            d === selected() ? "selected" : "",
        ].join(" ")
    })
    return (
        <button
            class={cls}
            onClicked={() => {
                const d = day.peek()
                setSelected(selected.peek() === d ? "" : d)
                if (d.slice(0, 7) !== month.peek().slice(0, 7)) setMonth(d.slice(0, 8) + "01")
            }}
        >
            <overlay>
                <label label={day((d) => String(Number(d.slice(8))))} />
                <box
                    $type="overlay"
                    class="calendar-dot"
                    canTarget={false}
                    halign={Gtk.Align.CENTER}
                    valign={Gtk.Align.END}
                    visible={tasks((n) => n > 0)}
                />
            </overlay>
        </button>
    )
}

export function Month() {
    return (
        <box
            class="calendar"
            orientation={Gtk.Orientation.VERTICAL}
            spacing={2}
            $={(self) => onScroll(self, (dy) => turn(dy > 0 ? 1 : -1))}
        >
            <box class="calendar-header">
                <button class="calendar-title" tooltipText="Back to today" hexpand halign={Gtk.Align.START} onClicked={resetCalendar}>
                    <label label={month((m) => parseDate(m)!.format("%B %Y")!)} />
                </button>
                <button class="icon-button small" tooltipText="Previous month" onClicked={() => turn(-1)}>
                    <Icon name="chevron_left" size={20} />
                </button>
                <button class="icon-button small" tooltipText="Next month" onClicked={() => turn(1)}>
                    <Icon name="chevron_right" size={20} />
                </button>
            </box>
            <box homogeneous>
                {Array.from({ length: 7 }, (_, i) => (
                    <label class="calendar-weekday" label={days((d) => parseDate(d[i])!.format("%a")!.slice(0, 3))} />
                ))}
            </box>
            {Array.from({ length: 6 }, (_, week) => (
                <box homogeneous>
                    {Array.from({ length: 7 }, (_, i) => (
                        <Day index={week * 7 + i} />
                    ))}
                </box>
            ))}
        </box>
    )
}
