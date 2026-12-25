// Grid with all workspaces.
import { Gtk } from "ags/gtk4"
import { HState } from "../../shared/lib/hyprland"
import { workspaceTitle } from "../../shared/services/desktop/workspaces"
import { settings } from "../../shared/settings/options"
import { createPreview, monitorArea, Preview } from "./workspace-preview"

const PREVIEW_W = 300
const PER_ROW = 5

/** Workspace grid + special workspace row, maintained imperatively. */
export function createGrid(close: () => void) {
    const root = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 16,
        cssClasses: ["overview-grid"],
    })
    const grid = new Gtk.Grid({ rowSpacing: 12, columnSpacing: 12, halign: Gtk.Align.CENTER })
    const specialRow = new Gtk.Box({ spacing: 12, halign: Gtk.Align.CENTER, cssClasses: ["overview-specials"] })
    root.append(grid)
    root.append(specialRow)

    let normal = new Map<string, Preview>()
    let specials = new Map<string, Preview>()
    let layoutKey = ""
    let height = 0

    function update(s: HState) {
        const focused = s.monitors.find((m) => m.focused) ?? s.monitors[0]
        const area = monitorArea(focused)
        const h = Math.round((PREVIEW_W * area.h) / area.w)
        if (h !== height) {
            // monitor aspect changed: rebuild everything
            height = h
            layoutKey = ""
            normal = new Map()
            specials = new Map()
        }

        const set = new Set<number>()
        for (const w of s.workspaces) if (w.id > 0) set.add(w.id)
        for (const c of s.clients) if (c.workspace.id > 0) set.add(c.workspace.id)
        for (let i = 1; i <= settings.bar.minWorkspaces.peek(); i++) set.add(i)
        const ids = [...set].sort((a, b) => a - b)
        const sws = settings.bar.specialWorkspaces.peek()

        const names = settings.workspaces.peek()
        const label = (id: number) => workspaceTitle(String(id), names[id] ?? {})

        const key = `${ids.map((id) => `${id}:${label(id)}`).join(",")}|${sws.map((w) => `${w.name}:${w.icon}:${w.label}`).join(",")}|${h}`
        if (key !== layoutKey) {
            layoutKey = key
            let child = grid.get_first_child()
            while (child) {
                const next = child.get_next_sibling()
                grid.remove(child)
                child = next
            }
            child = specialRow.get_first_child()
            while (child) {
                const next = child.get_next_sibling()
                specialRow.remove(child)
                child = next
            }

            const nextNormal = new Map<string, Preview>()
            ids.forEach((id, i) => {
                const k = `${id}:${label(id)}`
                const p = normal.get(k) ?? createPreview({ kind: "normal", id, label: label(id) }, PREVIEW_W, h, close)
                nextNormal.set(k, p)
                grid.attach(p.widget, i % PER_ROW, Math.floor(i / PER_ROW), 1, 1)
            })
            normal = nextNormal

            const nextSpecial = new Map<string, Preview>()
            const sw = Math.round(PREVIEW_W * 0.75)
            const sh = Math.round(h * 0.75)
            for (const ws of sws) {
                const k = `${ws.name}:${ws.icon}:${ws.label}`
                const p = specials.get(k) ?? createPreview({ kind: "special", ...ws }, sw, sh, close)
                nextSpecial.set(k, p)
                specialRow.append(p.widget)
            }
            specials = nextSpecial
            specialRow.visible = sws.length > 0
        }

        for (const p of normal.values()) p.update(s)
        for (const p of specials.values()) p.update(s)
    }

    return { widget: root, update }
}
