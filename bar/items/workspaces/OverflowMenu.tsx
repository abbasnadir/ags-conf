// Menu with the workspaces that don't fit in the bar.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState, For } from "gnim"
import { dsp, hstate, refOf } from "../../../shared/lib/hyprland"
import { ellipsize } from "../../../shared/lib/util"
import { workspaceLook, workspaceTitle } from "../../../shared/services/desktop/workspaces"
import { Edge } from "../../../shared/settings/bar"
import { Icon } from "../../../shared/ui/Icon"
import { Minimap } from "./Minimap"

export function OverflowMenu({ ids, monitor, edge }: { ids: Accessor<string[]>; monitor: string; edge: Edge }) {
    let menu: Gtk.MenuButton
    const [mapHeight] = createState(40)

    return (
        <menubutton
            class="workspace-more"
            visible={ids((i) => i.length > 0)}
            tooltipText={ids((i) => `${i.length} more workspace${i.length === 1 ? "" : "s"}`)}
            direction={edge === "top" ? Gtk.ArrowType.DOWN : Gtk.ArrowType.UP}
            $={(self) => (menu = self)}
        >
            <box>
                <label label={ids((i) => `+${i.length}`)} />
                <Icon name={edge === "top" ? "expand_more" : "expand_less"} size={16} />
            </box>
            <popover class="workspace-menu" hasArrow={false}>
                <scrolledwindow hscrollbarPolicy={Gtk.PolicyType.NEVER} propagateNaturalHeight maxContentHeight={480}>
                    <box orientation={Gtk.Orientation.VERTICAL} spacing={2} widthRequest={300}>
                        <For each={ids}>
                            {(id) => {
                                const windows = hstate((s) => s.clients.filter((c) => refOf(c.workspace) === id))
                                return (
                                    <button
                                        class="list-item"
                                        onClicked={() => {
                                            menu.popdown()
                                            dsp.focusWorkspace(id)
                                        }}
                                    >
                                        <box spacing={12} class="workspace">
                                            <Minimap
                                                monitor={monitor}
                                                height={mapHeight}
                                                match={(c) => refOf(c.workspace) === id}
                                            />
                                            <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER}>
                                                <label
                                                    class="list-title"
                                                    label={createComputed(() => workspaceTitle(id, workspaceLook(id)()))}
                                                    halign={Gtk.Align.START}
                                                />
                                                <label
                                                    class="list-subtitle"
                                                    halign={Gtk.Align.START}
                                                    label={windows((w) =>
                                                        w.length === 0
                                                            ? "Empty"
                                                            : w.length === 1
                                                              ? ellipsize(w[0].title || w[0].class, 32)
                                                              : `${ellipsize(w[0].title || w[0].class, 22)} +${w.length - 1}`,
                                                    )}
                                                />
                                            </box>
                                        </box>
                                    </button>
                                )
                            }}
                        </For>
                    </box>
                </scrolledwindow>
            </popover>
        </menubutton>
    )
}
