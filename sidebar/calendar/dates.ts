// Which month is shown, which day is picked, and the days on screen.
import GLib from "gi://GLib"
import { createState, createComputed } from "gnim"
import { sh } from "../../shared/lib/util"
import { isoDate, parseDate } from "../../shared/services/desktop/tasks"
import { whileOpen } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"

export const localNow = () => GLib.DateTime.new_now_local()
const [today, setToday] = createState(isoDate(localNow()))
export { today }
/** First day of the month on screen */
export const [month, setMonth] = createState(today.peek().slice(0, 8) + "01")
/** Day whose tasks are listed, "" for all tasks */
export const [selected, setSelected] = createState("")

/** What the calendar shows: the days of a month, the months of a year, or twelve years */
export const [view, setView] = createState<"days" | "months" | "years">("days")

whileOpen("sidebar", 30, () => {
    const date = isoDate(localNow())
    if (date !== today.peek()) setToday(date)
})

export function resetCalendar() {
    setMonth(isoDate(localNow()).slice(0, 8) + "01")
    setSelected("")
    setView("days")
}

export const year = month((m) => Number(m.slice(0, 4)))
/** First of the twelve years on screen */
export const firstYear = year((y) => y - (y % 12))

const STEP = { days: 1, months: 12, years: 12 * 12 }

/** One page back (-1) or forward (1). */
export function turn(direction: number) {
    const next = parseDate(month.peek())!.add_months(direction * STEP[view.peek()])!
    if (next.get_year() >= 1900 && next.get_year() < 2200) setMonth(isoDate(next))
}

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

/** Days of the previous month in the first week */
const daysBefore = createComputed(() => (parseDate(month())!.get_day_of_week() - weekStart() + 7) % 7)

/** Six weeks, the most a month can touch. How many are on screen is in `weeks`. */
export const days = createComputed(() => {
    const first = parseDate(month())!
    return Array.from({ length: 42 }, (_, i) => isoDate(first.add_days(i - daysBefore())!))
})

export const weeks = createComputed(() => {
    const last = parseDate(month())!.add_months(1)!.add_days(-1)!
    return Math.ceil((daysBefore() + last.get_day_of_month()) / 7)
})
