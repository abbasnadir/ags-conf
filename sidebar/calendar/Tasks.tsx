// Tasks of the picked day.
import { Gtk } from "ags/gtk4"
import { createComputed, For } from "gnim"
import { describeDue, isOnDay, isOverdue, parseDate, removeTask, toggleTask } from "../../shared/services/desktop/tasks"
import { settings } from "../../shared/settings/options"
import { Task } from "../../shared/settings/types"
import { Icon } from "../../shared/ui/Icon"
import { AddTask } from "./AddTask"
import { selected, setSelected, today } from "./dates"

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

export function Tasks() {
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
