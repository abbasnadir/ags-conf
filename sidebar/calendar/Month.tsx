// The calendar: its header and the days of a month.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { isOnDay, parseDate } from "../../shared/services/desktop/tasks"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { MonthPicker, YearPicker } from "./Picker"
import { days, firstYear, month, resetCalendar, selected, setMonth, setSelected, setView, today, turn, view, weeks, year } from "./dates"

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

const ZOOM_OUT = { days: "months", months: "years", years: "days" } as const

function Header() {
    const title = createComputed(() => {
        if (view() === "days") return parseDate(month())!.format("%B %Y")!
        return view() === "months" ? String(year()) : `${firstYear()} – ${firstYear() + 11}`
    })
    const away = createComputed(() => view() !== "days" || selected() !== "" || month().slice(0, 7) !== today().slice(0, 7))
    return (
        <box class="calendar-header" spacing={2}>
            <button
                class="calendar-title"
                tooltipText={view((v) => (v === "days" ? "Pick a month" : v === "months" ? "Pick a year" : "Back to the days"))}
                onClicked={() => setView(ZOOM_OUT[view.peek()])}
            >
                <box spacing={2}>
                    <label label={title} />
                    <Icon name={view((v) => (v === "years" ? "arrow_drop_up" : "arrow_drop_down"))} size={20} />
                </box>
            </button>
            <box hexpand />
            <button class="pill-button" valign={Gtk.Align.CENTER} visible={away} onClicked={resetCalendar}>
                <label label="Today" />
            </button>
            <button class="icon-button small" tooltipText="Back" onClicked={() => turn(-1)}>
                <Icon name="chevron_left" size={20} />
            </button>
            <button class="icon-button small" tooltipText="Forward" onClicked={() => turn(1)}>
                <Icon name="chevron_right" size={20} />
            </button>
        </box>
    )
}

export function Month() {
    return (
        <box class="calendar" orientation={Gtk.Orientation.VERTICAL} spacing={2}>
            <Header />
            <MonthPicker />
            <YearPicker />
            <box orientation={Gtk.Orientation.VERTICAL} spacing={2} visible={view((v) => v === "days")}>
                <box homogeneous>
                    {Array.from({ length: 7 }, (_, i) => (
                        <label class="calendar-weekday" label={days((d) => parseDate(d[i])!.format("%a")!.slice(0, 3))} />
                    ))}
                </box>
                {Array.from({ length: 6 }, (_, week) => (
                    <box homogeneous visible={weeks((n) => week < n)}>
                        {Array.from({ length: 7 }, (_, i) => (
                            <Day index={week * 7 + i} />
                        ))}
                    </box>
                ))}
            </box>
        </box>
    )
}
