import { Accessor, createComputed } from "gnim"
import { BarEdge, BarLayout, BarModule, BarSlot, edgeOptions, settings } from "../../lib/settings"

export type Edge = BarEdge

export const BARS = { top: edgeOptions("top"), bottom: edgeOptions("bottom") }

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

/** Height available inside a rounded bar group; matches --bar-group-* in services/theme.ts. */
export const groupHeight = (edge: Edge) => createComputed(() => BARS[edge].height() - 2 * BARS[edge].padding())
