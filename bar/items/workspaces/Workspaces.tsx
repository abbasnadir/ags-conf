// Workspaces. The bar shows the ones in use, and puts those that don't fit in a menu or a second row.
import { Gtk } from "ags/gtk4"
import { createComputed, For } from "gnim"
import { dsp, hstate, refOf } from "../../../shared/lib/hyprland"
import { nextWorkspace, sorted, usedWorkspaces } from "../../../shared/services/desktop/workspaces"
import { Edge, groupHeight } from "../../../shared/settings/bar"
import { settings } from "../../../shared/settings/options"
import { onScroll } from "../../../shared/ui/gestures"
import { monitorFor } from "./Minimap"
import { OverflowMenu } from "./OverflowMenu"
import { SpecialButton, WorkspaceButton } from "./buttons"
import { fit, roomFor } from "./fit"

export default function Workspaces({ monitor, edge }: { monitor: string; edge: Edge }) {
    const { emptyWorkspaces, workspaceStyle, previewSize, specialWorkspaces } = settings.bar
    const group = groupHeight(edge)
    const [room, watchRoom] = roomFor(edge)
    const oneRow = createComputed(() => Math.round((group() - 10) * previewSize()))
    const halfRow = createComputed(() => Math.round((Math.floor((group() - 2) / 2) - 2) * previewSize()))

    const layout = createComputed(() => {
        const s = hstate()
        const used = usedWorkspaces(s)
        const windows = new Set(s.clients.map((c) => refOf(c.workspace)))
        // Being on an empty one already is enough.
        if (emptyWorkspaces() === "next" && used.every((id) => windows.has(id))) used.push(nextWorkspace(used))
        const ids = sorted(used)
        const screen = monitorFor(s.monitors, monitor)
        const active = screen && refOf(screen.activeWorkspace)
        const occupied = new Set(active ? [...windows, active] : windows)
        const rank = (id: string) => (id === active ? 0 : windows.has(id) ? 1 : 2)
        const important = [...ids].sort((a, b) => rank(a) - rank(b))
        return fit(ids, important, occupied, room(), [oneRow(), halfRow()], screen ? screen.width / screen.height : 16 / 9)
    })
    const twoRows = layout((l) => l.second.length > 0)
    const height = createComputed(() => (twoRows() ? halfRow() : oneRow()))
    const button = (id: string) => <WorkspaceButton id={id} monitor={monitor} height={height} />
    let magic: Gtk.Box

    return (
        <box
            class={createComputed(() => `bar-group workspaces ${workspaceStyle()} ${twoRows() ? "two-rows" : ""}`)}
            spacing={4}
            $={(self) => {
                onScroll(self, (dy) => dsp.focusWorkspace(dy > 0 ? "e+1" : "e-1"))
                watchRoom(self, magic)
            }}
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
            <box class="workspace-separator" visible={specialWorkspaces.get((s) => s.length > 0)} />
            <box spacing={4} $={(self) => (magic = self)}>
                <For each={specialWorkspaces.get((s) => s.map((w) => w.name))}>
                    {(name: string) => <SpecialButton name={name} monitor={monitor} height={oneRow} />}
                </For>
            </box>
        </box>
    )
}
