// Options of the bars with shared and per-bar values, and the list of bar items.
// A new item needs an entry in MODULE_INFO here and in bar/items/index.tsx.
import { Accessor, createComputed } from "gnim"
import { BarLayout, BarModule, BarSlot } from "./bar-layouts"
import { settings } from "./options"
import { field, Option } from "./store"
import { BarEdge, EdgeValues } from "./types"

/** What both bars use unless they have their own value. */
const sharedEdge: { [K in keyof EdgeValues]: Option<EdgeValues[K]> } = {
    style: settings.bar.style,
    height: settings.bar.height,
    opacity: settings.theme.barOpacity,
    padding: settings.bar.padding,
    sidePadding: settings.bar.sidePadding,
    spacing: settings.bar.spacing,
    gap: settings.bar.gap,
}
const EDGE_KEYS = Object.keys(sharedEdge) as (keyof EdgeValues)[]
type EdgeOptions = typeof sharedEdge

const mapEdge = (make: (key: keyof EdgeValues) => unknown) =>
    Object.fromEntries(EDGE_KEYS.map((k) => [k, make(k)])) as EdgeOptions

/** Shape and sizes of one bar. */
export const edgeOptions = (edge: BarEdge) =>
    mapEdge((k) => field<unknown>(settings.bar.perEdge, edge, k, sharedEdge[k] as Option<unknown>))

export const BARS = { top: edgeOptions("top"), bottom: edgeOptions("bottom") }

/**
 * Shape and sizes of both bars: setting one also replaces what the single bars had. Reads as what the bars
 * really look like, or as the shared value where they differ.
 */
export const bothEdges = mapEdge((key) => {
    const shared = sharedEdge[key] as Option<unknown>
    const get = createComputed(() => {
        const [top, bottom] = [BARS.top[key](), BARS.bottom[key]()]
        if (top === bottom || !hasBar("bottom")()) return top
        return hasBar("top")() ? shared() : bottom
    })
    const option = (() => get()) as Option<unknown>
    option.get = get
    option.peek = () => get.peek()
    option.set = (value) => {
        shared.set(value)
        const { perEdge } = settings.bar
        const own = perEdge.peek()
        if (!own.top?.[key] && own.top?.[key] !== 0 && !own.bottom?.[key] && own.bottom?.[key] !== 0) return
        perEdge.set({ top: { ...own.top, [key]: undefined }, bottom: { ...own.bottom, [key]: undefined } })
    }
    return option
})

/** "Top bar 30%, bottom bar 40%" when the bars differ in one of these, otherwise "". */
export function barsDiffer(...keys: (keyof EdgeValues)[]) {
    return (format: (value: any) => string) =>
        createComputed(() => {
            if (!hasBar("top")() || !hasBar("bottom")()) return ""
            const key = keys.find((k) => BARS.top[k]() !== BARS.bottom[k]())
            return key ? `Different: top bar ${format(BARS.top[key]())}, bottom bar ${format(BARS.bottom[key]())}` : ""
        })
}

export const itemOption = <T>(id: BarModule, prop: string, fallback: T) =>
    field<T>(settings.bar.items, id, prop, fallback)

export type Edge = BarEdge

/** Name and icon of every bar module, for the layout editor. */
export const MODULE_INFO: Record<BarModule, { label: string; icon: string }> = {
    launcher: { label: "Launcher", icon: "apps" },
    workspaces: { label: "Workspaces", icon: "view_carousel" },
    window: { label: "Window title", icon: "title" },
    clock: { label: "Clock", icon: "schedule" },
    media: { label: "Media", icon: "music_note" },
    tray: { label: "Tray icons", icon: "widgets" },
    status: { label: "Status", icon: "signal_wifi_4_bar" },
    notifications: { label: "Notifications", icon: "notifications" },
    ai: { label: "AI chat", icon: "smart_toy" },
    power: { label: "Power", icon: "power_settings_new" },
}

export const MODULES = Object.keys(MODULE_INFO) as BarModule[]

/** Modules in a slot. Ignores unknown names, since settings.json can be edited by hand. */
export function slotModules(layout: BarLayout, slot: BarSlot): BarModule[] {
    return [...new Set(layout[slot] ?? [])].filter((m) => m in MODULE_INFO)
}

const edges: Record<Edge, Accessor<boolean>> = {
    top: settings.bar.modules.get((l) => edgeUsed(l, "top")),
    bottom: settings.bar.modules.get((l) => edgeUsed(l, "bottom")),
}

function edgeUsed(layout: BarLayout, edge: Edge) {
    return (["left", "center", "right"] as const).some((s) => slotModules(layout, `${edge}-${s}`).length > 0)
}

export const hasBar = (edge: Edge) => edges[edge]

/** Height available inside a rounded bar group; matches --bar-group-* in shared/services/look/stylesheet.ts. */
export const groupHeight = (edge: Edge) => createComputed(() => BARS[edge].height() - 2 * BARS[edge].padding())
