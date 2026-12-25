// Workspaces: which ones are shown, and in how many rows.
import { Gtk } from "ags/gtk4"
import { createComputed, For } from "gnim"
import { dsp, hstate } from "../../../shared/lib/hyprland"
import { isPinned } from "../../../shared/services/desktop/workspaces"
import { Edge, groupHeight } from "../../../shared/settings/bar"
import { settings } from "../../../shared/settings/options"
import { onScroll } from "../../../shared/ui/gestures"
import { monitorFor } from "./Minimap"
import { OverflowMenu } from "./OverflowMenu"
import { SpecialButton, WorkspaceButton } from "./buttons"

const PINNABLE = Array.from({ length: 10 }, (_, i) => i + 1)

export default function Workspaces({ monitor, edge }: { monitor: string; edge: Edge }) {
    const { maxWorkspaces, overflow, workspaceStyle, previewSize, magicPreviewSize } = settings.bar

    /** Split into the bar's row(s) and the overflow menu. */
    const layout = createComputed(() => {
        const s = hstate()
        const occupied = new Set(s.clients.map((c) => c.workspace.id).filter((id) => id > 0))
        const set = new Set(occupied)
        for (const m of s.monitors) if (m.activeWorkspace.id > 0) set.add(m.activeWorkspace.id)
        const pinned = new Set(PINNABLE.filter(isPinned))
        pinned.forEach((id) => set.add(id))
        const ids = [...set].sort((a, b) => a - b)
        const active = monitorFor(s.monitors, monitor)?.activeWorkspace.id
        // Pinned ones are always in the bar, even when there are more of them than usually fit.
        const max = Math.max(maxWorkspaces(), pinned.size + (active && !pinned.has(active) ? 1 : 0))

        if (ids.length <= max || overflow() === "all") return { first: ids, second: [], menu: [] }
        if (overflow() === "rows") {
            const half = Math.ceil(ids.length / 2)
            return { first: ids.slice(0, half), second: ids.slice(half), menu: [] }
        }
        // The focused workspace always stays in the bar, then pinned ones and ones with windows.
        const rank = (id: number) => (id === active ? 0 : pinned.has(id) ? 1 : occupied.has(id) ? 2 : 3)
        const shown = new Set([...ids].sort((a, b) => rank(a) - rank(b) || a - b).slice(0, max))
        return { first: ids.filter((id) => shown.has(id)), second: [], menu: ids.filter((id) => !shown.has(id)) }
    })
    const twoRows = layout((l) => l.second.length > 0)
    const group = groupHeight(edge)
    const height = createComputed(() =>
        Math.round((twoRows() ? Math.floor((group() - 2) / 2) - 2 : group() - 10) * previewSize()),
    )
    const magicHeight = createComputed(() => Math.round((group() - 10) * magicPreviewSize()))
    const button = (id: number) => <WorkspaceButton id={id} monitor={monitor} height={height} />

    return (
        <box
            class={createComputed(() => `bar-group workspaces ${workspaceStyle()} ${twoRows() ? "two-rows" : ""}`)}
            spacing={4}
            $={(self) => onScroll(self, (dy) => dsp.focusWorkspace(dy > 0 ? "e+1" : "e-1"))}
        >
            {/* For re-appends its children on change, so it needs its own container to keep order. */}
            <box orientation={Gtk.Orientation.VERTICAL} spacing={2} valign={Gtk.Align.CENTER}>
                <box spacing={4}>
                    <For each={layout((l) => l.first)}>{button}</For>
                </box>
                <box spacing={4} visible={twoRows}>
                    <For each={layout((l) => l.second)}>{button}</For>
                </box>
            </box>
            <OverflowMenu ids={layout((l) => l.menu)} monitor={monitor} edge={edge} />
            <box class="workspace-separator" visible={settings.bar.specialWorkspaces.get((s) => s.length > 0)} />
            <box spacing={4}>
                <For each={settings.bar.specialWorkspaces.get((s) => s.map((w) => w.name))}>
                    {(name: string) => <SpecialButton name={name} monitor={monitor} height={magicHeight} />}
                </For>
            </box>
        </box>
    )
}
