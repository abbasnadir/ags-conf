// Grid with all workspaces.
import { Gtk } from "ags/gtk4"
import { HState } from "../../shared/lib/hyprland"
import { nextWorkspace, usedWorkspaces, workspaceTitle } from "../../shared/services/desktop/workspaces"
import { settings } from "../../shared/settings/options"
import { createPreview, monitorArea, Preview } from "./workspace-preview"

/** What the overview needs around the previews: per column, per row, and once for all of them */
const EXTRA = { column: 32, row: 58, width: 50, height: 170 }

/** Part of the screen that a preview takes at most, so that two workspaces don't fill all of it */
const BIGGEST = 0.3

/** As many next to each other as makes the previews biggest, times the size picked in Customize. */
function arrange(area: { w: number; h: number }, normal: number, magic: number) {
    let best = { perRow: 1, w: 0 }
    for (let perRow = 1; perRow <= Math.max(normal, magic); perRow++) {
        const rows = Math.ceil(normal / perRow) + Math.ceil(magic / perRow)
        const byWidth = (area.w - EXTRA.width) / perRow - EXTRA.column
        const byHeight = (((area.h - EXTRA.height) / rows - EXTRA.row) * area.w) / area.h
        const w = Math.min(byWidth, byHeight, area.w * BIGGEST)
        if (w >= best.w) best = { perRow, w }
    }
    const w = Math.round(Math.max(120, best.w * settings.overview.scale.peek()))
    return { perRow: best.perRow, w, h: Math.round((w * area.h) / area.w) }
}

function clear(grid: Gtk.Grid) {
    for (let child = grid.get_first_child(); child; child = grid.get_first_child()) grid.remove(child)
}

/** Workspace grid + the magic workspaces below, maintained imperatively. */
export function createGrid(close: () => void) {
    const root = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 16,
        cssClasses: ["overview-grid"],
    })
    const grid = new Gtk.Grid({ rowSpacing: 12, columnSpacing: 12, halign: Gtk.Align.CENTER })
    const specialGrid = new Gtk.Grid({ rowSpacing: 12, columnSpacing: 12, halign: Gtk.Align.CENTER, cssClasses: ["overview-specials"] })
    root.append(grid)
    root.append(specialGrid)

    let normal = new Map<string, Preview>()
    let specials = new Map<string, Preview>()
    let layoutKey = ""
    let size = ""

    function update(s: HState) {
        const focused = s.monitors.find((m) => m.focused) ?? s.monitors[0]
        const area = monitorArea(focused)

        const names = settings.workspaces.peek()
        // The ones in use, those with a name, and always an empty one to drag windows to.
        const named = Object.keys(names).filter((id) => names[id].label).map(Number)
        const used = [...new Set([...usedWorkspaces(s), ...named])]
        const ids = [...used, nextWorkspace(used)].sort((a, b) => a - b)
        const sws = settings.bar.specialWorkspaces.peek()

        const { perRow, w, h } = arrange(area, ids.length, sws.length)
        const newSize = [w, h, perRow].join()
        if (newSize !== size) {
            size = newSize
            layoutKey = ""
            normal = new Map()
            specials = new Map()
        }

        const label = (id: number) => workspaceTitle(String(id), names[id] ?? {})

        const key = `${ids.map((id) => `${id}:${label(id)}`).join(",")}|${sws.map((w) => `${w.name}:${w.icon}:${w.label}`).join(",")}`
        if (key !== layoutKey) {
            layoutKey = key
            clear(grid)
            clear(specialGrid)

            const nextNormal = new Map<string, Preview>()
            ids.forEach((id, i) => {
                const k = `${id}:${label(id)}`
                const p = normal.get(k) ?? createPreview({ kind: "normal", id, label: label(id) }, w, h, close)
                nextNormal.set(k, p)
                grid.attach(p.widget, i % perRow, Math.floor(i / perRow), 1, 1)
            })
            normal = nextNormal

            const nextSpecial = new Map<string, Preview>()
            sws.forEach((ws, i) => {
                const k = `${ws.name}:${ws.icon}:${ws.label}`
                const p =
                    specials.get(k) ?? createPreview({ kind: "special", ...ws }, w, h, close)
                nextSpecial.set(k, p)
                specialGrid.attach(p.widget, i % perRow, Math.floor(i / perRow), 1, 1)
            })
            specials = nextSpecial
            specialGrid.visible = sws.length > 0
        }

        for (const p of normal.values()) p.update(s)
        for (const p of specials.values()) p.update(s)
    }

    return { widget: root, update }
}
