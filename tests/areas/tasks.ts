// Tasks and their reminders.
import AstalNotifd from "gi://AstalNotifd"
import GLib from "gi://GLib"
import * as tasks from "../../shared/services/desktop/tasks"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { area, equal, has, ok, test, until } from "../lib"

const today = () => GLib.DateTime.new_now_local()
const day = (offset: number) => tasks.isoDate(today().add_days(offset)!)
const only = () => settings.todo.peek()[0]
const clear = () => settings.todo.set([])
const notices = () => AstalNotifd.get_default().get_notifications().filter((n) => n.appName === "Reminder")

area("tasks", () => {
    test("reads times and dates", () => {
        for (const [text, time] of [["6pm", "18:00"], ["6 am", "06:00"], ["12am", "00:00"], ["12pm", "12:00"], ["18", "18:00"], ["1830", "18:30"], ["18:30", "18:30"], ["7.05", "07:05"], [" 9 ", "09:00"], ["24", null], ["13pm", null], ["0am", null], ["10:75", null], ["", null], ["soon", null]] as const)
            equal(tasks.parseTime(text), time, text)
        equal(tasks.parseDate("2026-12-25", "18:30")?.format("%F %H:%M"), "2026-12-25 18:30")
        equal(tasks.parseDate("2026-02-30"), null)
        for (const wrong of ["", "25.12.2026", "2026-1-1"]) equal(tasks.parseDate(wrong), null)
        equal(tasks.parseDate("2026-12-25", "6pm"), null)
    })

    test("adds, finishes and removes", () => {
        clear()
        tasks.addTask("Milk")
        equal([only().text, only().done, only().date], ["Milk", false, undefined])
        tasks.toggleTask(only().id!)
        equal(only().done, true)
        tasks.toggleTask(only().id!)
        equal(only().done, false)
        tasks.removeTask(only().id!)
        equal(settings.todo.peek(), [])
    })

    test("a time without a date is today, or tomorrow when it is over", () => {
        clear()
        const earlier = today().add_hours(-1)!
        if (earlier.get_day_of_month() !== today().get_day_of_month()) return
        tasks.addTask("Late", "", earlier.format("%H:%M")!)
        equal(only().date, day(1))
    })

    test("a repeating task goes on with its next day", () => {
        for (const [repeat, next] of [["daily", day(1)], ["weekly", day(7)]] as const) {
            clear()
            tasks.addTask("Again", day(0), "23:59", repeat)
            tasks.toggleTask(only().id!)
            equal([only().date, only().done], [next, false], repeat)
        }
        clear()
        tasks.addTask("Old", "2020-01-31", "10:00", "monthly")
        ok(only().date! >= day(0), only().date)
    })

    test("knows on which days a task is", () => {
        const on = (repeat: "" | "daily" | "weekly" | "monthly", when: string) => tasks.isOnDay({ text: "", done: false, date: "2026-01-31", repeat }, when)
        ok(on("", "2026-01-31") && !on("", "2026-02-01") && !on("daily", "2026-01-30"))
        ok(on("daily", "2027-05-05") && on("weekly", "2026-02-07") && !on("weekly", "2026-02-08"))
        ok(on("monthly", "2026-03-31") && !on("monthly", "2026-02-28"))
        ok(!tasks.isOnDay({ text: "", done: false }, "2026-01-01"))
    })

    test("knows what is late, and says when a task is", () => {
        const task = (date?: string, time?: string, more = {}) => ({ text: "", done: false, date, time, ...more })
        ok(tasks.isOverdue(task(day(-1))) && !tasks.isOverdue(task(day(0))) && !tasks.isOverdue(task()))
        ok(!tasks.isOverdue(task(day(-1), "", { done: true })))
        ok(tasks.isPast(day(0), "00:00") && !tasks.isPast(day(1), "00:00"))
        equal(tasks.describeDue(task()), "")
        equal(tasks.describeDue(task(day(0), "18:30")), "Today, 18:30")
        equal(tasks.describeDue(task(day(1), "", { repeat: "daily" })), "Tomorrow · Daily")
        equal(tasks.describeDue(task(day(-1))), "Yesterday")
        has(tasks.describeDue(task("2031-01-02")), /2 \w+ 2031/)
    })

    test("reminds of a task, and the buttons on it work", async () => {
        clear()
        settings.todo.set([{ id: "due", text: "Call <b>Ann</b>", done: false, date: day(-1), time: "10:00" }])
        const notice = await until(() => notices()[0])
        has(notice.summary, "Call")
        equal(notice.get_actions().map((a) => a.label), ["Done", "In 10 minutes"])
        ok(only().reminded)
        notice.get_actions()[1].invoke()
        await until(() => only().snoozedUntil)
        ok(only().snoozedUntil! > today().to_unix() + 500)
        // Time is over
        settings.todo.set([{ ...only(), snoozedUntil: today().to_unix() - 1 }])
        const again = await until(() => notices().find((n) => n !== notice))
        equal(only().snoozedUntil, undefined)
        again.get_actions()[0].invoke()
        await until(() => only().done)
    })

    test("a repeating one reminds once and moves on, and one that comes soon waits", async () => {
        const before = notices().length
        settings.todo.set([
            { id: "r", text: "Repeats", done: false, date: day(-3), time: "10:00", repeat: "daily" },
            { id: "s", text: "Soon", done: false, date: day(0), time: "", snoozedUntil: today().to_unix() + 2 },
        ])
        await until(() => notices().some((n) => n.summary === "Repeats"))
        const repeats = settings.todo.peek().find((t) => t.id === "r")!
        ok(repeats.date! >= day(0))
        equal(notices().find((n) => n.summary === "Repeats")!.get_actions().length, 1)
        await until(() => notices().some((n) => n.summary === "Soon"))
        equal(notices().length, before + 2)
        clear()
    })

    test("the time for tasks without one can be changed", async () => {
        settings.tasks.remindAt.set("")
        settings.todo.set([{ id: "d", text: "No time", done: false, date: day(0) }])
        ok(!only().reminded)
        settings.tasks.remindAt.set("00:00")
        await until(() => only()?.reminded)
        resetOptions("tasks.")
        clear()
    })
})
