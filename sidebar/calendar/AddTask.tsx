// Fields for a new task.
import { Gtk } from "ags/gtk4"
import { createState, onCleanup } from "gnim"
import { localNow } from "../../shared/lib/util"
import { addTask, isoDate, isPast, parseDate, parseTime } from "../../shared/services/desktop/tasks"
import { Repeat } from "../../shared/settings/types"
import { Icon } from "../../shared/ui/Icon"
import { selected } from "./dates"

const REPEATS: Repeat[] = ["", "daily", "weekly", "monthly"]

export function AddTask() {
    let entry: Gtk.Entry
    let timeEntry: Gtk.Entry
    const [repeat, setRepeat] = createState<Repeat>("")
    const [error, setError] = createState("")
    /** Day for the new task when none is clicked in the calendar */
    const [pick, setPick] = createState<"" | "today" | "tomorrow">("")

    onCleanup(selected.subscribe(() => setError("")))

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
        if (date && !repeat.peek() && isPast(date, time)) {
            setError(isPast(date) ? "That day is already over" : "That time is already over")
            return timeEntry.grab_focus()
        }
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
            onClicked={() => {
                setPick(pick.peek() === id ? "" : id)
                setError("")
            }}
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
                    onNotifyText={() => setError("")}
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
