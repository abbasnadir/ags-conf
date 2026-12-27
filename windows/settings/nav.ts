// Which page of the Customize window is open, and which screen of it, e.g. the clock on the Bar page.
import { createComputed, createState } from "gnim"

export type PageId = "home" | "theme" | "lock" | "bar" | "sidebar" | "windows" | "workspaces" | "shortcuts" | "power" | "system" | "css"

const PAGE_IDS: PageId[] = ["home", "theme", "lock", "bar", "sidebar", "windows", "workspaces", "shortcuts", "power", "system", "css"]

/** Other names, also those of older versions that scripts may still use */
const ALIASES: Record<string, string> = {
    look: "theme",
    personalization: "theme",
    personalisation: "theme",
    wallpaper: "theme/wallpaper",
    "windows/wallpaper": "theme/wallpaper",
    backgrounds: "windows",
    panels: "sidebar",
    music: "windows/media",
    ai: "windows/ai",
    notifications: "windows/notifications",
    overview: "windows/overview",
    "windows/lock": "lock",
    login: "lock",
    layout: "bar",
    battery: "bar/battery",
    programs: "system",
    tools: "system",
    pc: "system",
    device: "system",
}

type Place = { page: PageId; detail: string | null }
const [place, setPlace] = createState<Place>({ page: "home", detail: null })
/** Screens that led to the one that is open */
const [trail, setTrail] = createState<Place[]>([])
/** Whether goBack leads somewhere, also from a page */
export const canGoBack = trail((t) => t.length > 0)

export const page = place((p) => p.page)

/** What is open on the detail screen of a page, or null. */
export const detailOf = <T extends string>(id: PageId) =>
    createComputed(() => (place().page === id ? (place().detail as T | null) : null))

/** Opens a page such as "bar", or a screen of it such as "bar/clock". Unknown ones are ignored. */
export function goTo(path: string) {
    const [, name, detail] = (ALIASES[path] ?? path).match(/^([^/]*)\/?(.*)$/s)!
    const id = PAGE_IDS.find((p) => p === name)
    if (!id) return
    const from = place.peek()
    const next = { page: id, detail: detail || null }
    if (from.page === next.page && from.detail === next.detail) return
    // Screens of a page lead back to it, and from there to where it was opened.
    const inside = from.page === id && from.detail === null
    setTrail(inside && canGoBack.peek() ? [...trail.peek(), from] : [])
    setPlace(next)
}

/** The same from another screen, which `goBack` then returns to. */
export function goOn(path: string) {
    const from = [...trail.peek(), place.peek()]
    goTo(path)
    setTrail(from)
}

/** What to give to goTo to come back here. */
export function currentPlace() {
    const { page, detail } = place.peek()
    return detail === null ? page : `${page}/${detail}`
}

/** Leaves the screen; false when there is nothing to go back to. */
export function goBack() {
    const { page, detail } = place.peek()
    const last = trail.peek().at(-1)
    if (!last && detail === null) return false
    setTrail(trail.peek().slice(0, -1))
    setPlace(last ?? { page, detail: null })
    return true
}
