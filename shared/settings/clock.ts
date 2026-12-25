// How the time and date are written. Used by the clock in the bar, and everything else that shows a time.
import GLib from "gi://GLib"
import { itemOption } from "./bar"

export const clock = {
    /** see the "Clock" options in windows/settings/pages/bar/ItemOptions.tsx */
    time: itemOption("clock", "time", "%H:%M"),
    date: itemOption("clock", "date", "%a %d %b"),
    layout: itemOption<"beside" | "before" | "below">("clock", "layout", "beside"),
    timeSize: itemOption("clock", "timeSize", 15),
    dateSize: itemOption("clock", "dateSize", 12),
    weight: itemOption<"300" | "500" | "700">("clock", "weight", "700"),
}

/** The current time in a strftime format, null when it isn't a valid one. */
export const formatNow = (format: string) => GLib.DateTime.new_now_local().format(format)?.trim() ?? null

/** Hours and minutes, with AM and PM when the clock has them too. */
export const shortTime = () => (/%(-?[Il]|[rpP])/.test(clock.time.peek()) ? "%-I:%M %p" : "%H:%M")
