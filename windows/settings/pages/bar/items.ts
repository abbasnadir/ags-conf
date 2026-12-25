// Where the bar items are, and moving them.
import { createState } from "gnim"
import { Edge, slotModules } from "../../../../shared/settings/bar"
import { BAR_SLOTS, BarLayout, BarModule, BarSlot } from "../../../../shared/settings/bar-layouts"
import { settings } from "../../../../shared/settings/options"

export const { modules } = settings.bar
export const [selected, setSelected] = createState<BarModule | null>(null)

/** Leaves the detail screen; false when there was none. */
export function closeItem() {
    const open = selected.peek() !== null
    setSelected(null)
    return open
}

export function slotOf(layout: BarLayout, id: BarModule): BarSlot | undefined {
    return BAR_SLOTS.find((s) => slotModules(layout, s).includes(id))
}

/** Move a module to a slot (undefined = hidden), at `index` or the end. */
export function place(id: BarModule, slot?: BarSlot, index?: number) {
    const next: BarLayout = {}
    for (const s of BAR_SLOTS) next[s] = slotModules(modules.peek(), s).filter((m) => m !== id)
    if (slot) next[slot]!.splice(index ?? next[slot]!.length, 0, id)
    modules.set(next)
}

export function shift(id: BarModule, delta: number) {
    const slot = slotOf(modules.peek(), id)
    if (!slot) return
    const list = slotModules(modules.peek(), slot)
    const to = list.indexOf(id) + delta
    if (to >= 0 && to < list.length) place(id, slot, to)
}

export const SLOT_LABELS = ["Left", "Center", "Right"]
export const EDGES: Edge[] = ["top", "bottom"]
export const slotAt = (edge: Edge, i: number) => `${edge}-${SLOT_LABELS[i].toLowerCase()}` as BarSlot
export const edgeName = (edge: Edge) => (edge === "top" ? "Top bar" : "Bottom bar")
