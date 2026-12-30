// How many workspaces fit in the bar: the room that the other items leave, and the width of each button.
import { Gtk } from "ags/gtk4"
import { Accessor, createState, onCleanup } from "gnim"
import { hstate } from "../../../shared/lib/hyprland"
import { debounce } from "../../../shared/lib/util"
import { lookOf, shortName } from "../../../shared/services/desktop/workspaces"
import { BARS, Edge } from "../../../shared/settings/bar"
import { settings } from "../../../shared/settings/options"

const GAP = 4
/** The button of the menu */
const MENU = 56

/** Width of a button with the gap after it, about the same as in styles/bar/_workspaces.scss. */
function buttonWidth(id: string, height: number, ratio: number, empty: boolean) {
    const { look, label: own, icon } = lookOf(id)
    const name = shortName(id)
    const label = own || (icon || name === id ? "" : name)
    const style = look && look !== "default" ? look : settings.bar.workspaceStyle()
    if (style === "dots") return 32 + GAP
    if (style === "preview" && !empty) return Math.round(height * ratio) + 6 + GAP
    return Math.max(24, Math.min(label.length, 14) * 7 + (icon ? 21 : 0)) + 6 + GAP
}

export type Fitting = { first: string[]; second: string[]; menu: string[] }

/**
 * Splits workspaces into one row, or two with half the height, and the menu. The ones that come first in
 * `important` stay in the bar.
 */
export function fit(ids: string[], important: string[], occupied: Set<string>, room: number, heights: [number, number], ratio: number): Fitting {
    const width = (list: string[], height: number) => list.reduce((sum, id) => sum + buttonWidth(id, height, ratio, !occupied.has(id)), 0)
    if (width(ids, heights[0]) <= room) return { first: ids, second: [], menu: [] }
    const rows = settings.bar.overflow() === "rows" ? 2 : 1
    const height = heights[rows - 1]
    const all = width(ids, height) <= room * rows - (rows - 1) * height * ratio
    const space = (room - (all ? 0 : MENU)) * rows - (rows - 1) * height * ratio
    const shown: string[] = []
    for (const id of important) if (!shown.length || width([...shown, id], height) <= space) shown.push(id)
    const inBar = ids.filter((id) => shown.includes(id))
    const menu = ids.filter((id) => !shown.includes(id))
    if (rows === 1) return { first: inBar, second: [], menu }
    const half = width(inBar, height) / 2
    const first = inBar.filter((_, i) => width(inBar.slice(0, i + 1), height) <= half + height * ratio)
    return { first, second: inBar.slice(first.length), menu }
}

const naturalWidth = (widget: Gtk.Widget) => widget.measure(Gtk.Orientation.HORIZONTAL, -1)[1]

/** Width that the bar has left for `widget`, without moving what is in the center. */
function freeWidth(widget: Gtk.Widget, edge: Edge): number {
    let slot: Gtk.Widget = widget
    let item: Gtk.Widget = widget
    while (slot.get_parent() && !(slot.get_parent() instanceof Gtk.CenterBox)) [item, slot] = [slot, slot.get_parent()!]
    const bar = slot.get_parent() as Gtk.CenterBox | null
    if (!bar?.get_width()) return Infinity
    const { sidePadding, spacing } = BARS[edge]
    const total = bar.get_width() - 2 * sidePadding.peek()
    let others = 0
    for (let c = slot.get_first_child(); c; c = c.get_next_sibling()) if (c !== item && c.visible) others += naturalWidth(c) + spacing.peek()
    const [start, center, end] = [bar.get_start_widget(), bar.get_center_widget(), bar.get_end_widget()].map((w) => (w ? naturalWidth(w) : 0))
    if (slot === bar.get_center_widget()) return total - 2 * (Math.max(start, end) + spacing.peek()) - others
    const opposite = slot === bar.get_start_widget() ? end : start
    return (center ? (total - center) / 2 : total - opposite) - spacing.peek() - others
}

/** Room for the numbered workspaces in `group`, which also holds `fixed`. Infinity until the bar has a size. */
export function roomFor(edge: Edge): [Accessor<number>, (group: Gtk.Widget, fixed: Gtk.Widget) => void] {
    const [room, setRoom] = createState(Infinity)
    const watch = (group: Gtk.Widget, fixed: Gtk.Widget) => {
        const measure = debounce(120, () => {
            if (!group.get_mapped()) return
            const next = freeWidth(group, edge) - naturalWidth(fixed) - 24
            // Small changes, such as the seconds of the clock, shouldn't move workspaces around.
            if (!Number.isFinite(room.peek()) || Math.abs(next - room.peek()) > 12) setRoom(next)
        })
        group.connect("map", measure)
        const { modules, items, perEdge, height } = settings.bar
        for (const o of [hstate, modules.get, items.get, perEdge.get, height.get]) onCleanup(o.subscribe(measure))
    }
    return [room, watch]
}
