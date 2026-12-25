// Picks a month or a year, opened with the title of the calendar.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed } from "gnim"
import { parseDate } from "../../shared/services/desktop/tasks"
import { firstYear, month, setMonth, setView, today, view, year } from "./dates"

const pad = (n: number) => String(n).padStart(2, "0")

/** Twelve buttons in rows of three. */
function Grid({ name, label, isShown, isNow, onPick }: {
    name: "months" | "years"
    label: (index: number) => Accessor<string> | string
    isShown: (index: number) => boolean
    isNow: (index: number) => boolean
    onPick: (index: number) => void
}) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} visible={view((v) => v === name)}>
            {[0, 3, 6, 9].map((row) => (
                <box homogeneous>
                    {[row, row + 1, row + 2].map((i) => (
                        <button
                            class={createComputed(() => `calendar-pick ${isNow(i) ? "today" : ""} ${isShown(i) ? "selected" : ""}`)}
                            onClicked={() => onPick(i)}
                        >
                            <label label={label(i)} />
                        </button>
                    ))}
                </box>
            ))}
        </box>
    )
}

export function MonthPicker() {
    const date = (y: number, index: number) => `${y}-${pad(index + 1)}-01`
    return (
        <Grid
            name="months"
            label={(i) => parseDate(date(2024, i))!.format("%B")!}
            isShown={(i) => month() === date(year(), i)}
            isNow={(i) => date(year(), i).slice(0, 7) === today().slice(0, 7)}
            onPick={(i) => {
                setMonth(date(year.peek(), i))
                setView("days")
            }}
        />
    )
}

export function YearPicker() {
    return (
        <Grid
            name="years"
            label={(i) => firstYear((y) => String(y + i))}
            isShown={(i) => year() === firstYear() + i}
            isNow={(i) => Number(today().slice(0, 4)) === firstYear() + i}
            onPick={(i) => {
                setMonth(`${firstYear.peek() + i}${month.peek().slice(4)}`)
                setView("months")
            }}
        />
    )
}
