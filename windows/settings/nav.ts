// Which page of the Customize window is open, and which part of it, e.g. the clock on the Bar page.
import { createComputed, createState } from "gnim"

export type PageId = "theme" | "backgrounds" | "bar" | "panels" | "workspaces" | "shortcuts" | "power" | "system" | "css"

const PAGE_IDS: PageId[] = ["theme", "backgrounds", "bar", "panels", "workspaces", "shortcuts", "power", "system", "css"]

/** Other names, also those of older versions that scripts may still use */
const ALIASES: Record<string, string> = {
    look: "theme",
    wallpaper: "backgrounds",
    sidebar: "panels",
    music: "panels",
    ai: "backgrounds/ai",
    layout: "bar",
    battery: "bar",
    programs: "system",
    tools: "system",
    pc: "system",
    device: "system",
}

const [place, setPlace] = createState<{ page: PageId; detail: string | null }>({ page: "theme", detail: null })

export const page = place((p) => p.page)

/** What is open on the detail screen of a page, or null. */
export const detailOf = <T extends string>(id: PageId) =>
    createComputed(() => (place().page === id ? (place().detail as T | null) : null))

/** Opens a page such as "bar", or a part of it such as "bar/clock". Unknown ones are ignored. */
export function goTo(path: string) {
    const [, name, detail] = (ALIASES[path] ?? path).match(/^([^/]*)\/?(.*)$/s)!
    const id = PAGE_IDS.find((p) => p === name)
    if (!id || path === currentPlace()) return
    setPlace({ page: id, detail: detail || null })
}

/** What to give to goTo to come back here. */
export function currentPlace() {
    const { page, detail } = place.peek()
    return detail === null ? page : `${page}/${detail}`
}

/** Leaves the detail screen; false when there was none. */
export function goBack() {
    const { page, detail } = place.peek()
    if (detail !== null) setPlace({ page, detail: null })
    return detail !== null
}
