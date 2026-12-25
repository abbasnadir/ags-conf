// Where the bar items are, and moving them.
import { Edge, slotModules } from "../../../../shared/settings/bar"
import { BAR_SLOTS, BarLayout, BarModule, BarSlot } from "../../../../shared/settings/bar-layouts"
import { settings } from "../../../../shared/settings/options"
import { detailOf } from "../../nav"
import { moved } from "../../rows/drag"

export const { modules } = settings.bar
export const selected = detailOf<BarModule>("bar")

/** What the search finds on the detail screens */
export const ITEM_WORDS: Partial<Record<BarModule, string>> = {
    clock: "time date format seconds 12 24 hours size bold",
    window: "title app icon length",
    media: "song title length",
    tray: "icons fold size",
    status: "icons battery percentage network bluetooth sound microphone",
    notifications: "bell number",
}

export function slotOf(layout: BarLayout, id: BarModule): BarSlot | undefined {
    return BAR_SLOTS.find((s) => slotModules(layout, s).includes(id))
}

/** Move a module to a slot (undefined = hidden), in front of another one or to the end. */
export function place(id: BarModule, slot?: BarSlot, before: string | null = null) {
    const next: BarLayout = {}
    for (const s of BAR_SLOTS) {
        const list = slotModules(modules.peek(), s)
        next[s] = s === slot ? moved(list, id, before) : list.filter((m) => m !== id)
    }
    modules.set(next)
}

export const SLOT_LABELS = ["Left", "Center", "Right"]
export const slotAt = (edge: Edge, i: number) => `${edge}-${SLOT_LABELS[i].toLowerCase()}` as BarSlot
export const edgeName = (edge: Edge) => (edge === "top" ? "Top bar" : "Bottom bar")
