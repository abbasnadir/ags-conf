// Which page of the Customize window is open, and which screen of it, e.g. the clock on the Bar page.
import { createComputed, createState } from "gnim"

export type PageId = "theme" | "bar" | "sidebar" | "windows" | "workspaces" | "shortcuts" | "power" | "system" | "css"

const PAGE_IDS: PageId[] = ["theme", "bar", "sidebar", "windows", "workspaces", "shortcuts", "power", "system", "css"]

/** Other names, also those of older versions that scripts may still use */
const ALIASES: Record<string, string> = {
    look: "theme",
    wallpaper: "theme",
    backgrounds: "windows",
    panels: "sidebar",
    music: "windows/media",
    ai: "windows/ai",
    notifications: "windows/notifications",
    overview: "windows/overview",
    lock: "windows/lock",
    login: "windows/lock",
    layout: "bar",
    battery: "bar/battery",
    programs: "system",
    tools: "system",
    pc: "system",
    device: "system",
}

type Place = { page: PageId; detail: string | null }
const [place, setPlace] = createState<Place>({ page: "theme", detail: null })
/** Screens that led to the one that is open */
let trail: Place[] = []

export const page = place((p) => p.page)

/** What is open on the detail screen of a page, or null. */
export const detailOf = <T extends string>(id: PageId) =>
    createComputed(() => (place().page === id ? (place().detail as T | null) : null))

/** Opens a page such as "bar", or a screen of it such as "bar/clock". Unknown ones are ignored. */
export function goTo(path: string) {
    const [, name, detail] = (ALIASES[path] ?? path).match(/^([^/]*)\/?(.*)$/s)!
    const id = PAGE_IDS.find((p) => p === name)
    if (!id) return
    trail = []
    if (path !== currentPlace()) setPlace({ page: id, detail: detail || null })
}

/** The same from another screen, which `goBack` then returns to. */
export function goOn(path: string) {
    const from = [...trail, place.peek()]
    goTo(path)
    trail = from
}

/** What to give to goTo to come back here. */
export function currentPlace() {
    const { page, detail } = place.peek()
    return detail === null ? page : `${page}/${detail}`
}

/** Leaves the detail screen; false when there was none. */
export function goBack() {
    const { page, detail } = place.peek()
    if (detail === null) return false
    setPlace(trail.pop() ?? { page, detail: null })
    return true
}
