// Places on the bars, the items that can go there, and the ready-made layouts.

export const BAR_SLOTS = ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"] as const
export type BarSlot = (typeof BAR_SLOTS)[number]
export type BarModule =
    | "launcher"
    | "workspaces"
    | "window"
    | "clock"
    | "media"
    | "tray"
    | "status"
    | "notifications"
    | "ai"
    | "power"
/** Modules per slot, in order. Modules that are in no slot are hidden. */
export type BarLayout = Partial<Record<BarSlot, BarModule[]>>

export const BAR_LAYOUTS: { id: string; label: string; icon: string; layout: BarLayout }[] = [
    {
        id: "two",
        label: "Two bars",
        icon: "splitscreen",
        layout: {
            "top-left": ["launcher", "media"],
            "top-center": ["clock"],
            "top-right": ["status", "notifications"],
            "bottom-center": ["workspaces"],
            "bottom-right": ["tray"],
        },
    },
    {
        id: "one",
        label: "One bar",
        icon: "toolbar",
        layout: {
            "top-left": ["launcher", "workspaces"],
            "top-center": ["clock", "media"],
            "top-right": ["tray", "status", "notifications"],
        },
    },
    {
        id: "bottom",
        label: "Bottom bar",
        icon: "bottom_navigation",
        layout: {
            "bottom-left": ["launcher", "workspaces"],
            "bottom-center": ["clock", "media"],
            "bottom-right": ["tray", "status", "notifications"],
        },
    },
    {
        id: "minimal",
        label: "Minimal",
        icon: "remove",
        layout: {
            "top-left": ["workspaces"],
            "top-center": ["clock"],
            "top-right": ["status"],
        },
    },
]
