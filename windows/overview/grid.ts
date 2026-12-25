// Grid with all workspaces.
import { Gtk } from "ags/gtk4"
import { HState } from "../../shared/lib/hyprland"
import { isPinned, workspaceTitle } from "../../shared/services/desktop/workspaces"
import { settings } from "../../shared/settings/options"
import { createPreview, monitorArea, Preview } from "./workspace-preview"

/** What the overview needs around the previews: per column, per row, and once for all of them */
const EXTRA = { column: 32, row: 58, width: 50, height: 170 }

/** Size of a preview: the part picked in Customize of the biggest size that lets all of them fit on the screen. */
function previewSize(area: { w: number; h: number }, rows: number, perRow: number) {
    const byWidth = (area.w - EXTRA.width) / perRow - EXTRA.column
    const byHeight = (((area.h - EXTRA.height) / rows - EXTRA.row) * area.w) / area.h
    const w = Math.round(Math.max(120, Math.min(byWidth, byHeight) * settings.overview.scale.peek()))
    return { w, h: Math.round((w * area.h) / area.w) }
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

        const perRow = settings.overview.perRow.peek()
        const set = new Set<number>()
        for (const w of s.workspaces) if (w.id > 0) set.add(w.id)
        for (const c of s.clients) if (c.workspace.id > 0) set.add(c.workspace.id)
        // The first row is always full, so that there are empty ones to drag windows to.
        for (let i = 1; i <= 10; i++) if (i <= perRow || isPinned(i)) set.add(i)
        const ids = [...set].sort((a, b) => a - b)
        const sws = settings.bar.specialWorkspaces.peek()

        const rows = Math.ceil(ids.length / perRow) + Math.ceil(sws.length / perRow)
        const { w, h } = previewSize(area, rows, perRow)
        const magic = settings.overview.magicSize.peek()
        const newSize = [w, h, magic, perRow].join()
        if (newSize !== size) {
            size = newSize
            layoutKey = ""
            normal = new Map()
            specials = new Map()
        }

        const names = settings.workspaces.peek()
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
                    specials.get(k) ?? createPreview({ kind: "special", ...ws }, Math.round(w * magic), Math.round(h * magic), close)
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
