import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createState, createComputed, For } from "gnim"
import { sh } from "../../shared/lib/util"
import {
    addTask,
    describeDue,
    isoDate,
    isOnDay,
    isOverdue,
    parseDate,
    parseTime,
    removeTask,
    toggleTask,
} from "../../shared/services/desktop/tasks"
import { whileOpen } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { Repeat, Task } from "../../shared/settings/types"
import { Icon } from "../../shared/ui/Icon"

const localNow = () => GLib.DateTime.new_now_local()
const [today, setToday] = createState(isoDate(localNow()))
/** First day of the month on screen */
const [month, setMonth] = createState(today.peek().slice(0, 8) + "01")
/** Day whose tasks are listed, "" for all tasks */
const [selected, setSelected] = createState("")

whileOpen("sidebar", 30, () => {
    const date = isoDate(localNow())
    if (date !== today.peek()) setToday(date)
})

export function resetCalendar() {
    setMonth(isoDate(localNow()).slice(0, 8) + "01")
    setSelected("")
}

const turn = (months: number) => setMonth(isoDate(parseDate(month.peek())!.add_months(months)!))

// 1 = Monday ... 7 = Sunday, like GLib
const [localeStart, setLocaleStart] = createState(1)
sh(["locale", "first_weekday", "week-1stday"]).then((out) => {
    const [first, base] = out.trim().split("\n")
    // week-1stday is a Sunday (19971130) or a Monday (19971201)
    if (first && base) setLocaleStart((((base.endsWith("30") ? 6 : 0) + Number(first) - 1) % 7) + 1)
})
const START = { monday: 1, saturday: 6, sunday: 7 }
const weekStart = createComputed(() => {
    const s = settings.tasks.weekStart()
    return s === "auto" ? localeStart() : START[s]
})

/** The six weeks on screen */
const days = createComputed(() => {
    const first = parseDate(month())!
    const before = (first.get_day_of_week() - weekStart() + 7) % 7
    return Array.from({ length: 42 }, (_, i) => isoDate(first.add_days(i - before)!))
})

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

function Month() {
    return (
        <box
            class="calendar"
            orientation={Gtk.Orientation.VERTICAL}
            spacing={2}
            $={(self) => {
                const scroll = new Gtk.EventControllerScroll({
                    flags: Gtk.EventControllerScrollFlags.VERTICAL | Gtk.EventControllerScrollFlags.DISCRETE,
                })
                scroll.connect("scroll", (_, _dx, dy) => (turn(dy > 0 ? 1 : -1), true))
                self.add_controller(scroll)
            }}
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

const REPEATS: Repeat[] = ["", "daily", "weekly", "monthly"]

function AddTask() {
    let entry: Gtk.Entry
    let timeEntry: Gtk.Entry
    const [repeat, setRepeat] = createState<Repeat>("")
    const [error, setError] = createState("")
    /** Day for the new task when none is clicked in the calendar */
    const [pick, setPick] = createState<"" | "today" | "tomorrow">("")

    const add = () => {
        const text = entry.text.trim()
        if (!text) return entry.grab_focus()
        const time = timeEntry.text.trim() ? parseTime(timeEntry.text) : ""
        if (time === null) {
            setError("Write the time like 18:30 or 6pm")
            return timeEntry.grab_focus()
        }
        const now = localNow()
        const date =
            selected.peek() || (pick.peek() === "today" ? isoDate(now) : pick.peek() === "tomorrow" ? isoDate(now.add_days(1)!) : "")
        // A repeat needs a day to start from.
        addTask(text, date || (repeat.peek() ? isoDate(now) : ""), time, repeat.peek())
        entry.text = ""
        timeEntry.text = ""
        setRepeat("")
        setPick("")
        setError("")
        entry.grab_focus()
    }
    const chip = (id: "today" | "tomorrow", label: string) => (
        <button
            class={pick((p) => `chip ${p === id ? "active" : ""}`)}
            visible={selected((s) => s === "")}
            onClicked={() => setPick(pick.peek() === id ? "" : id)}
        >
            <label label={label} />
        </button>
    )

    return (
        <box class="task-add" orientation={Gtk.Orientation.VERTICAL} spacing={6}>
            <box spacing={6}>
                <entry hexpand placeholderText="Add a task or reminder" $={(self) => (entry = self)} onActivate={add} />
                <button class="icon-button" tooltipText="Add" onClicked={add}>
                    <Icon name="add" size={20} />
                </button>
            </box>
            <box spacing={6}>
                <box class="task-day" spacing={4} visible={selected((s) => s !== "")}>
                    <Icon name="event" size={16} class="accent" />
                    <label label={selected((s) => (s ? parseDate(s)!.format("%a %-d %b")! : ""))} />
                </box>
                {chip("today", "Today")}
                {chip("tomorrow", "Tomorrow")}
                <entry
                    class="task-time"
                    widthChars={6}
                    maxWidthChars={6}
                    placeholderText="18:30"
                    tooltipText="Time of the reminder"
                    $={(self) => (timeEntry = self)}
                    onActivate={add}
                />
                <button
                    class={repeat((r) => `chip ${r ? "active" : ""}`)}
                    tooltipText="Repeat"
                    onClicked={() => setRepeat(REPEATS[(REPEATS.indexOf(repeat.peek()) + 1) % REPEATS.length])}
                >
                    <box spacing={4}>
                        <Icon name="repeat" size={16} />
                        <label label={repeat((r) => (r ? r[0].toUpperCase() + r.slice(1) : "Once"))} />
                    </box>
                </button>
            </box>
            <label class="error-text" label={error} visible={error((e) => e !== "")} halign={Gtk.Align.START} />
        </box>
    )
}

function TaskRow({ task: t }: { task: Task }) {
    // Being late depends on the time, so it is checked again every time the list is looked at.
    const cls = today(() => `todo-item ${t.done ? "done" : isOverdue(t) ? "overdue" : ""}`)
    return (
        <box class={cls} spacing={8}>
            <button class="icon-button small" valign={Gtk.Align.CENTER} onClicked={() => toggleTask(t.id!)}>
                <Icon name={t.done ? "check_circle" : "radio_button_unchecked"} size={18} fill={t.done} />
            </button>
            <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                <label class="task-text" label={t.text} halign={Gtk.Align.START} wrap wrapMode={2} xalign={0} />
                {t.date && (
                    <label
                        class="task-due"
                        label={today(() => (t.snoozedUntil ? "Snoozed" : describeDue(t)))}
                        halign={Gtk.Align.START}
                    />
                )}
            </box>
            <button class="icon-button small" tooltipText="Delete" valign={Gtk.Align.CENTER} onClicked={() => removeTask(t.id!)}>
                <Icon name="close" size={16} />
            </button>
        </box>
    )
}

/** Open ones by date, then those without one, then the finished. */
const order = (t: Task) => `${t.done ? 1 : 0}${t.date ? `0${t.date}${t.time || "24"}` : "1"}`

function Tasks() {
    const list = createComputed(() => {
        const day = selected()
        const all = settings.todo().filter((t) => !day || isOnDay(t, day))
        return [...all].sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0))
    })
    return (
        <box class="todo" orientation={Gtk.Orientation.VERTICAL} spacing={6}>
            <box>
                <label
                    class="section-label"
                    label={selected((s) => (s ? parseDate(s)!.format("%A, %-d %B")! : "Tasks"))}
                    hexpand
                    halign={Gtk.Align.START}
                />
                <button class="pill-button" visible={selected((s) => s !== "")} onClicked={() => setSelected("")}>
                    <label label="Show all" />
                </button>
            </box>
            <AddTask />
            <box orientation={Gtk.Orientation.VERTICAL} spacing={2}>
                <For each={list} id={(t: Task) => JSON.stringify(t)}>
                    {(t: Task) => <TaskRow task={t} />}
                </For>
            </box>
            <label class="dim empty-label" label="Nothing planned" visible={list((l) => l.length === 0)} />
        </box>
    )
}

export default function CalendarTab() {
    return (
        <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                <Month />
                <Tasks />
            </box>
        </scrolledwindow>
    )
}
