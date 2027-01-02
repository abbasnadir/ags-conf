// The sidebar: its main page, the calendar with its tasks, sound, and everything that can be switched there.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { calls, called, forgetCalls } from "../lib"
import { isoDate } from "../../shared/services/desktop/tasks"
import { gpuMode, gpuPending, canSwitchGpu, switchGpuMode } from "../../shared/services/devices/gpu"
import { fanFile, hasCoolerControl, openCoolerControl, setFan } from "../../shared/services/devices/fans"
import { sensors } from "../../shared/services/devices/sensors"
import { closePopup, openPopup, popupOpen } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import * as dates from "../../sidebar/calendar/dates"
import { page, setPage, setTab } from "../../sidebar/navigation"
import { all, area, equal, has, ok, press, sleep, test, textsIn, until, windowOf } from "../lib"
import { crawl } from "../screens"

const win = () => windowOf("sidebar")
const field = (placeholder: string) => all(win(), Gtk.Entry, (e) => e.get_mapped() && e.placeholderText === placeholder)[0]
const keepOpen = (arg?: string) => {
    if (!popupOpen("sidebar").peek()) openPopup("sidebar", arg)
    return win()
}

area("sidebar", () => {
    test("every control of the main page", async () => {
        openPopup("sidebar", "laptop")
        await sleep(600)
        const { used } = await crawl({
            root: () => {
                keepOpen("laptop")
                if (page.peek() !== "main") setPage("main")
                return win()
            },
            most: 120,
        })
        ok(used > 20, String(used))
        await sleep(500)
        resetOptions("")
    })

    test("every control of the sound page", async () => {
        const { used } = await crawl({
            root: () => {
                keepOpen("audio")
                if (page.peek() !== "audio") setPage("audio")
                return win()
            },
            skip: (name) => /Back$/.test(name),
        })
        ok(used > 2, String(used))
        has(textsIn(win()).join(), "Headphones")
    })

    test("temperatures and fans", async () => {
        await until(() => sensors.peek().cpu === 54, String(sensors.peek().cpu))
        equal(sensors.peek().fans, [1000, 2000])
        // CoolerControl has them.
        ok(hasCoolerControl && !setFan("max"))
        forgetCalls()
        openCoolerControl()
        await called("coolercontrol")
        equal(fanFile("/etc/passwd"), null)
        equal(fanFile("/sys/../etc/passwd"), null)
        equal(fanFile(""), null)
        equal(fanFile("/sys/class/hwmon/hwmon1/pwm1_enable"), "fakefans/pwm1_enable")
        equal(fanFile("fakefans/pwm1_enable"), "fakefans/pwm1_enable")
        equal(fanFile("other/pwm1_enable"), null)
    })

    test("switches the GPU when there are two", async () => {
        if (!canSwitchGpu.peek()) return
        equal(gpuMode.peek(), "hybrid")
        gpuPending.peek() && (await switchGpuMode("hybrid"))
        forgetCalls()
        await switchGpuMode("integrated")
        await called(/integrated/)
        await switchGpuMode("")
        ok(calls().length > 0)
    })

    test("the calendar turns to months and years", async () => {
        openPopup("sidebar", "calendar")
        setTab("calendar")
        await sleep(400)
        dates.resetCalendar()
        dates.setMonth("2026-02-01")
        for (const [start, first, weeks] of [["monday", "2026-01-26", 5], ["sunday", "2026-02-01", 4], ["saturday", "2026-01-31", 5]] as const) {
            settings.tasks.weekStart.set(start)
            equal([dates.days.peek()[0], dates.weeks.peek()], [first, weeks], start)
        }
        dates.turn(1)
        equal(dates.month.peek(), "2026-03-01")
        press(win(), "Pick a month")
        await sleep(50)
        press(win(), "Back")
        equal(dates.month.peek(), "2025-03-01")
        press(win(), "May")
        equal([dates.month.peek(), dates.view.peek()], ["2025-05-01", "days"])
        press(win(), "Pick a month")
        await sleep(50)
        press(win(), "Pick a year")
        await sleep(50)
        equal(dates.firstYear.peek(), 2016)
        press(win(), "Forward")
        equal(dates.year.peek(), 2037)
        press(win(), "2030")
        equal([dates.year.peek(), dates.view.peek()], [2030, "months"])
        dates.setMonth("1900-01-01")
        dates.turn(-1)
        equal(dates.month.peek(), "1900-01-01")
        press(win(), "Today")
        equal(dates.month.peek().slice(0, 7), dates.today.peek().slice(0, 7))
        resetOptions("tasks.")
    })

    test("tasks are added, finished and deleted", async () => {
        settings.todo.set([])
        const text = () => field("Add a task or reminder")
        const time = () => field("18:30")
        text().text = "Buy <b>milk</b>"
        press(win(), "Add")
        await sleep(100)
        has(textsIn(win()).join("\n"), "Buy <b>milk</b>")
        text().text = "Call"
        time().text = "never"
        press(win(), "Add")
        has(textsIn(win()).join(), "Write the time like 18:30 or 6pm")
        time().text = "9pm"
        press(win(), "Tomorrow")
        press(win(), "Repeat")
        press(win(), "Add")
        await sleep(100)
        const call = settings.todo.peek().find((t) => t.text === "Call")!
        equal([call.date, call.time, call.repeat], [isoDate(GLib.DateTime.new_now_local().add_days(1)!), "21:00", "daily"])
        has(textsIn(win()).join("\n"), "Tomorrow, 21:00 · Daily")
        // A day that is over
        dates.setSelected(isoDate(GLib.DateTime.new_now_local().add_days(-2)!))
        text().text = "Too late"
        press(win(), "Add")
        has(textsIn(win()).join(), "That day is already over")
        press(win(), "Show all")
        press(win(), "Today")
        text().text = "No repeat"
        time().text = "00:00"
        press(win(), "Add")
        has(textsIn(win()).join(), "That time is already over")
        time().text = ""
        press(win(), "Add")
        equal(settings.todo.peek().length, 3)
        await sleep(100)
        for (let i = 0; i < 3; i++) {
            press(win(), "Delete")
            await sleep(60)
        }
        equal(settings.todo.peek(), [])
        has(textsIn(win()).join(), "Nothing planned")
    })

    test("every control of the calendar", async () => {
        settings.todo.set([{ id: "a", text: "A", done: false }, { id: "b", text: "B", done: true, date: dates.today.peek() }])
        await sleep(100)
        const { used } = await crawl({ root: () => (setPage("main"), setTab("calendar"), keepOpen("calendar")), most: 100 })
        ok(used > 40, String(used))
        settings.todo.set([])
        closePopup("sidebar")
    })
})
