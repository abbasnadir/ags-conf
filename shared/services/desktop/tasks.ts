// Tasks from the sidebar calendar, and the reminders for those with a date.
import GLib from "gi://GLib"
import AstalNotifd from "gi://AstalNotifd"
import { DATA_DIRS, exists, sh } from "../../lib/util"
import { isUpdate } from "../../lib/allowed"
import { settings } from "../../settings/options"
import { tasks as checkTasks } from "../../settings/schema"
import { fileContent, waitFor } from "../../settings/store"
import { Repeat, Task } from "../../settings/types"

const SNOOZE_MINUTES = 10
const SOUND = DATA_DIRS.map((dir) => `${dir}/sounds/freedesktop/stereo/complete.oga`).find(exists)

const now = () => GLib.DateTime.new_now_local()
export const isoDate = (d: GLib.DateTime) => d.format("%Y-%m-%d")!

/** Local date and time from "2026-12-25" and "18:30", or null. */
export function parseDate(date: string, time = "12:00"): GLib.DateTime | null {
    const d = date.match(/^(\d{4})-(\d\d)-(\d\d)$/)
    const t = time.match(/^(\d\d):(\d\d)$/)
    if (!d || !t) return null
    return GLib.DateTime.new_local(Number(d[1]), Number(d[2]), Number(d[3]), Number(t[1]), Number(t[2]), 0)
}

/** "6pm", "18", "1830" or "18:30" -> "18:30". Null when it isn't a time. */
export function parseTime(text: string): string | null {
    const m = text.trim().toLowerCase().match(/^(\d{1,2})(?:[:.]?(\d\d))?\s*(am|pm)?$/)
    if (!m) return null
    let hour = Number(m[1])
    const minute = Number(m[2] ?? 0)
    if (m[3] && (hour < 1 || hour > 12)) return null
    if (m[3]) hour = (hour % 12) + (m[3] === "pm" ? 12 : 0)
    if (hour > 23 || minute > 59) return null
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
}

/** When to remind of a task, or null for never. */
function dueAt(t: Task) {
    const time = t.time || settings.tasks.remindAt.peek()
    return t.date && time ? parseDate(t.date, time) : null
}

const dueKey = (t: Task) => `${t.date} ${t.time || settings.tasks.remindAt.peek()}`

function nextDate(t: Task): string {
    const first = dueAt(t) ?? parseDate(t.date!)!
    const after = now()
    for (let i = 1; ; i++) {
        const d = t.repeat === "daily" ? first.add_days(i) : t.repeat === "weekly" ? first.add_weeks(i) : first.add_months(i)
        if (d!.compare(after) > 0) return isoDate(d!)
    }
}

const newId = () => GLib.uuid_string_random().slice(0, 8)
const update = (id: string, change: (t: Task) => Task) =>
    settings.todo.set(settings.todo.peek().map((t) => (t.id === id ? change(t) : t)))

/** Whether a day, or a time on it, is already over. */
export const isPast = (date: string, time = "") =>
    time ? parseDate(date, time)!.compare(now()) <= 0 : date < isoDate(now())

export function addTask(text: string, date = "", time = "", repeat: Repeat = "") {
    if (time && !date) {
        const today = parseDate(isoDate(now()), time)!
        date = isoDate(today.compare(now()) > 0 ? today : today.add_days(1)!)
    }
    const task: Task = { id: newId(), text, done: false, ...(date && { date, time, repeat }) }
    const due = dueAt(task)
    if (date && (due ? due.compare(now()) <= 0 : isPast(date))) {
        // A repeating one starts with its next time. For the others it's too late to remind.
        if (repeat) task.date = nextDate(task)
        else task.reminded = dueKey(task)
    }
    settings.todo.set([...settings.todo.peek(), task])
}

export const removeTask = (id: string) => settings.todo.set(settings.todo.peek().filter((t) => t.id !== id))

/** Repeating tasks move on to their next day instead. */
export const toggleTask = (id: string) =>
    update(id, (t) => (t.repeat && t.date ? { ...t, date: nextDate(t), snoozedUntil: undefined } : { ...t, done: !t.done, snoozedUntil: undefined }))

/** Whether a task falls on a day, counting its repeats. */
export function isOnDay(t: Task, day: string) {
    if (!t.date || day < t.date) return false
    if (day === t.date || t.repeat === "daily") return true
    if (t.repeat === "weekly") return parseDate(day)!.get_day_of_week() === parseDate(t.date)!.get_day_of_week()
    return t.repeat === "monthly" && day.slice(8) === t.date.slice(8)
}

export const isOverdue = (t: Task) => {
    if (t.done || !t.date) return false
    return isPast(t.date, t.time)
}

/** "Today, 18:30", "Tomorrow", "Fri 2 Jan" ... */
export function describeDue(t: Task) {
    if (!t.date) return ""
    const today = now()
    const d = parseDate(t.date)!
    const day =
        t.date === isoDate(today)
            ? "Today"
            : t.date === isoDate(today.add_days(1)!)
              ? "Tomorrow"
              : t.date === isoDate(today.add_days(-1)!)
                ? "Yesterday"
                : d.format(d.get_year() === today.get_year() ? "%a %-d %b" : "%-d %b %Y")!
    return [day, t.time].filter(Boolean).join(", ") + (t.repeat ? ` · ${t.repeat[0].toUpperCase()}${t.repeat.slice(1)}` : "")
}

/** Kept until they are answered, otherwise the buttons stop working. */
const shown = new Set<AstalNotifd.Notification>()

function remind(t: Task) {
    const n = new AstalNotifd.Notification({
        summary: t.text,
        body: describeDue(t),
        appName: "Reminder",
        appIcon: "alarm-symbolic",
        // stays on the screen, also with Do not disturb
        urgency: AstalNotifd.Urgency.CRITICAL,
    })
    const id = t.id!
    // A repeating one is already on its next day by the time this is clicked.
    if (!t.repeat) n.add_action(new AstalNotifd.Action({ id: "done", label: "Done" }))
    n.add_action(new AstalNotifd.Action({ id: "snooze", label: `In ${SNOOZE_MINUTES} minutes` }))
    n.connect("invoked", (_, action: string) => {
        if (action === "done") update(id, (x) => ({ ...x, done: true }))
        if (action === "snooze") update(id, (x) => ({ ...x, snoozedUntil: now().to_unix() + SNOOZE_MINUTES * 60 }))
        n.dismiss()
    })
    n.connect("resolved", () => shown.delete(n))
    shown.add(n)
    AstalNotifd.send_notification(n, null)
    if (settings.tasks.sound.peek() && SOUND) sh(["bash", "-c", `pw-play ${SOUND} || paplay ${SOUND}`])
}

let timer: number | null = null
let checking = false

function check() {
    if (timer !== null) GLib.source_remove(timer)
    timer = null
    const time = now().to_unix()
    let next = Infinity
    const due: Task[] = []
    for (const t of settings.todo.peek()) {
        if (t.done) continue
        const at = [
            t.snoozedUntil,
            t.reminded !== dueKey(t) ? dueAt(t)?.to_unix() : undefined,
        ].filter((x): x is number => x !== undefined)
        if (at.some((x) => x <= time)) due.push(t)
        for (const x of at) if (x > time) next = Math.min(next, x - time)
    }
    if (due.length) {
        checking = true
        for (const t of due) {
            remind(t)
            update(t.id!, (x) => {
                const { snoozedUntil: _, ...rest } = x
                const isDue = (dueAt(x)?.to_unix() ?? Infinity) <= time
                if (x.repeat && isDue) return { ...rest, date: nextDate(x) }
                return isDue ? { ...rest, reminded: dueKey(x) } : rest
            })
        }
        checking = false
        return check()
    }
    // Timers stand still while the PC sleeps, so never wait for long at once.
    if (next < Infinity) {
        timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, Math.min(60, Math.max(1, next)), () => {
            timer = null
            check()
            return GLib.SOURCE_REMOVE
        })
    }
}

export const addTasks = (list: Task[]) => settings.todo.set([...settings.todo.peek(), ...list])

/** Older versions had them in settings.json, which may also be from somebody else. */
function takeOld() {
    const old = checkTasks(fileContent.peek().todo) ?? []
    if (!old.length) return
    if (isUpdate) addTasks(old)
    else waitFor("todo", old)
}

export function initTasks() {
    const { todo, tasks } = settings
    takeOld()
    fileContent.subscribe(takeOld)
    if (todo.peek().some((t) => !t.id)) todo.set(todo.peek().map((t) => (t.id ? t : { ...t, id: newId() })))
    const changed = () => checking || check()
    todo.get.subscribe(changed)
    tasks.remindAt.get.subscribe(changed)
    // Missed ones show up once the shell is ready.
    GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => (check(), GLib.SOURCE_REMOVE))
}
