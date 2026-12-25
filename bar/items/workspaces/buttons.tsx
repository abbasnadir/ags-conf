// Button of one workspace, in the look picked in Customize.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, With } from "gnim"
import { dsp, hstate } from "../../../shared/lib/hyprland"
import { ellipsize } from "../../../shared/lib/util"
import { workspaceLook, workspaceTitle } from "../../../shared/services/desktop/workspaces"
import { Edge, groupHeight } from "../../../shared/settings/bar"
import { settings } from "../../../shared/settings/options"
import { WorkspaceLook } from "../../../shared/settings/types"
import { Icon } from "../../../shared/ui/Icon"
import { Minimap, monitorFor } from "./Minimap"

const plural = (n: number) => `${n} window${n === 1 ? "" : "s"}`

/** Icon if there is one, otherwise the name or number. */
function Badge({ look, fallback, class: cls }: { look: Accessor<WorkspaceLook>; fallback: string; class: string }) {
    const css = look((l) => (l.color ? `color: ${l.color};` : ""))
    return (
        <box spacing={3} class={cls} css={css} canTarget={false} halign={Gtk.Align.START} valign={Gtk.Align.CENTER}>
            <box visible={look((l) => !!l.icon)}>
                <Icon name={look((l) => l.icon ?? "")} size={12} />
            </box>
            <label visible={look((l) => !l.icon || !!l.label)} label={look((l) => ellipsize(l.label || fallback, 14))} />
        </box>
    )
}

/** Colored line under workspaces that have their own color. */
const colorLine = (look: Accessor<WorkspaceLook>) =>
    look((l) => (l.color ? `box-shadow: inset 0 -2px ${l.color};` : ""))

const styleOf = (look: Accessor<WorkspaceLook>) =>
    createComputed(() => {
        const own = look().look
        return own && own !== "default" ? own : settings.bar.workspaceStyle()
    })

export function WorkspaceButton({ id, monitor, height }: { id: number; monitor: string; height: Accessor<number> }) {
    const active = createComputed(() => monitorFor(hstate().monitors, monitor)?.activeWorkspace.id === id)
    const count = createComputed(() => hstate().clients.filter((c) => c.workspace.id === id).length)
    const look = workspaceLook(String(id))
    const classes = createComputed(() =>
        ["workspace", active() ? "active" : "", count() ? "occupied" : "empty"].join(" "),
    )
    const tooltip = createComputed(() => {
        const title = workspaceTitle(String(id), look())
        return count() ? `${title} · ${plural(count())}` : title
    })
    // Empty, unfocused workspaces collapse to a numbered pill; the rest show a live minimap.
    const expanded = createComputed(() => active() || count() > 0)

    return (
        <button class={classes} css={colorLine(look)} tooltipText={tooltip} onClicked={() => dsp.focusWorkspace(id)}>
            <box>
                <With value={styleOf(look)}>
                    {(style) =>
                        style === "dots" ? (
                            <box class="workspace-dot" valign={Gtk.Align.CENTER} />
                        ) : style === "numbers" ? (
                            <Badge class="workspace-pill number" look={look} fallback={String(id)} />
                        ) : (
                            <box>
                                <overlay visible={expanded}>
                                    <Minimap monitor={monitor} height={height} match={(c) => c.workspace.id === id} />
                                    <box $type="overlay" halign={Gtk.Align.START} valign={Gtk.Align.START} canTarget={false}>
                                        <Badge class="workspace-number" look={look} fallback={String(id)} />
                                    </box>
                                </overlay>
                                <box visible={expanded((e) => !e)}>
                                    <Badge class="workspace-pill" look={look} fallback={String(id)} />
                                </box>
                            </box>
                        )
                    }
                </With>
            </box>
        </button>
    )
}

export function SpecialButton({ name, monitor, edge }: { name: string; monitor: string; edge: Edge }) {
    const full = `special:${name}`
    const look = workspaceLook(full)
    const style = styleOf(look)
    const count = createComputed(() => hstate().clients.filter((c) => c.workspace.name === full).length)
    const active = createComputed(() => monitorFor(hstate().monitors, monitor)?.specialWorkspace?.name === full)

    return (
        <button
            class={createComputed(() =>
                ["workspace", "special", active() ? "active" : "", count() ? "occupied" : "empty"].join(" "),
            )}
            css={colorLine(look)}
            tooltipText={createComputed(() => `${workspaceTitle(full, look())} · ${plural(count())}`)}
            onClicked={() => dsp.toggleSpecial(name)}
        >
            <box spacing={6}>
                <box css={look((l) => (l.color ? `color: ${l.color};` : ""))}>
                    <Icon name={look((l) => l.icon || "auto_awesome")} size={16} />
                </box>
                <box visible={createComputed(() => style() === "preview" && (count() > 0 || active()))}>
                    <Minimap
                        monitor={monitor}
                        match={(c) => c.workspace.name === full}
                        height={groupHeight(edge)((h) => h - 18)}
                    />
                </box>
            </box>
        </button>
    )
}
