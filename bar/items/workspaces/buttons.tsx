// Button of one workspace, in the look picked in Customize.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, With } from "gnim"
import { dsp, hstate, refOf } from "../../../shared/lib/hyprland"
import { ellipsize } from "../../../shared/lib/util"
import { shortName, workspaceLook, workspaceTitle } from "../../../shared/services/desktop/workspaces"
import { settings } from "../../../shared/settings/options"
import { WorkspaceLook } from "../../../shared/settings/types"
import { Icon } from "../../../shared/ui/Icon"
import { Minimap, monitorFor } from "./Minimap"

const plural = (n: number) => `${n} window${n === 1 ? "" : "s"}`

/** Icon if there is one, otherwise the name or number. */
function Badge({ look, fallback, class: cls }: { look: Accessor<WorkspaceLook>; fallback: Accessor<string>; class: string }) {
    const css = look((l) => (l.color ? `color: ${l.color};` : ""))
    return (
        <box spacing={3} class={cls} css={css} canTarget={false} halign={Gtk.Align.START} valign={Gtk.Align.CENTER}>
            <box visible={look((l) => !!l.icon)}>
                <Icon name={look((l) => l.icon ?? "")} size={12} />
            </box>
            <label visible={look((l) => !l.icon || !!l.label)} label={createComputed(() => ellipsize(look().label || fallback(), 14))} />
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

export function WorkspaceButton({ id, monitor, height }: { id: string; monitor: string; height: Accessor<number> }) {
    const active = createComputed(() => {
        const screen = monitorFor(hstate().monitors, monitor)
        return !!screen && refOf(screen.activeWorkspace) === id
    })
    const count = createComputed(() => hstate().clients.filter((c) => refOf(c.workspace) === id).length)
    const look = workspaceLook(id)
    const name = createComputed(() => shortName(id))
    const classes = createComputed(() =>
        ["workspace", active() ? "active" : "", count() ? "occupied" : "empty"].join(" "),
    )
    const tooltip = createComputed(() => {
        const title = workspaceTitle(id, look())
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
                            <Badge class="workspace-pill number" look={look} fallback={name} />
                        ) : (
                            <box>
                                <overlay visible={expanded}>
                                    <Minimap monitor={monitor} height={height} match={(c) => refOf(c.workspace) === id} />
                                    <box $type="overlay" halign={Gtk.Align.START} valign={Gtk.Align.START} canTarget={false}>
                                        <Badge class="workspace-number" look={look} fallback={name} />
                                    </box>
                                </overlay>
                                <box visible={expanded((e) => !e)}>
                                    <Badge class="workspace-pill" look={look} fallback={name} />
                                </box>
                            </box>
                        )
                    }
                </With>
            </box>
        </button>
    )
}

export function SpecialButton({ name, monitor, height }: { name: string; monitor: string; height: Accessor<number> }) {
    const full = `special:${name}`
    const look = workspaceLook(full)
    const style = styleOf(look)
    const count = createComputed(() => hstate().clients.filter((c) => c.workspace.name === full).length)
    const active = createComputed(() => monitorFor(hstate().monitors, monitor)?.specialWorkspace?.name === full)
    const preview = createComputed(() => style() === "preview" && (count() > 0 || active()))

    return (
        <button
            class={createComputed(() =>
                ["workspace", "special", active() ? "active" : "", count() ? "occupied" : "empty"].join(" "),
            )}
            css={colorLine(look)}
            tooltipText={createComputed(() => `${workspaceTitle(full, look())} · ${plural(count())}`)}
            onClicked={() => dsp.toggleSpecial(name)}
        >
            <box>
                <box
                    class="workspace-icon"
                    css={look((l) => (l.color ? `color: ${l.color};` : ""))}
                    visible={look((l) => !!l.icon)}
                >
                    <Icon name={look((l) => l.icon ?? "")} size={16} />
                </box>
                <box class="workspace-dot" valign={Gtk.Align.CENTER} visible={createComputed(() => !look().icon && style() === "dots")} />
                {/* Without icon and preview there would be nothing to click. */}
                <label
                    class="workspace-name"
                    css={look((l) => (l.color ? `color: ${l.color};` : ""))}
                    label={look((l) => ellipsize(l.label || name, 14))}
                    visible={createComputed(() => !look().icon && style() !== "dots" && !preview())}
                />
                <box visible={preview}>
                    <Minimap monitor={monitor} height={height} match={(c) => c.workspace.name === full} />
                </box>
            </box>
        </button>
    )
}
