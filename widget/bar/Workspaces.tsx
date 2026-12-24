import { Gtk } from "ags/gtk4"
import { Accessor, For, With, createComputed, createState, onCleanup } from "gnim"
import { hstate, dsp, HClient, HMonitor } from "../../lib/hypr"
import { settings, SpecialWorkspace } from "../../lib/settings"
import { appIcon, gicon, Icon } from "../../lib/icons"
import { ellipsize } from "../../lib/util"
import { Edge, groupHeight } from "./layout"

function monitorFor(monitors: HMonitor[], name: string) {
    return monitors.find((m) => m.name === name) ?? monitors[0]
}

/**
 * A scaled-down picture of a workspace: every window drawn as a rounded box with its
 * app icon, positioned like on the real screen. Updated imperatively (Gtk.Fixed) so
 * a refresh only moves widgets instead of rebuilding the whole bar.
 */
export function Minimap({
    match,
    monitor,
    height,
}: {
    match: (c: HClient) => boolean
    monitor: string
    height: Accessor<number>
}) {
    const mon0 = monitorFor(hstate.peek().monitors, monitor)
    const ratio = mon0 ? mon0.width / mon0.height : 16 / 9
    const width = height((h) => Math.round(h * ratio))

    return (
        <Gtk.Fixed
            class="minimap"
            widthRequest={width}
            heightRequest={height}
            hexpand={false}
            vexpand={false}
            halign={Gtk.Align.CENTER}
            valign={Gtk.Align.CENTER}
            overflow={Gtk.Overflow.HIDDEN}
            $={(fixed) => {
                const children = new Map<string, { box: Gtk.Box; img: Gtk.Image }>()

                const update = () => {
                    const s = hstate.peek()
                    const mon = monitorFor(s.monitors, monitor)
                    if (!mon) return
                    const mapW = width.peek()
                    const mapH = height.peek()
                    const iconSize = mapH < 20 ? 10 : mapH < 34 ? 12 : 16
                    // reserved area (bar) excluded so tiled windows fill the preview
                    const [rl, rt, rr, rb] = mon.reserved ?? [0, 0, 0, 0]
                    const mw = mon.width / mon.scale - rl - rr
                    const mh = mon.height / mon.scale - rt - rb
                    const sx = mapW / mw
                    const sy = mapH / mh
                    const seen = new Set<string>()

                    for (const c of s.clients.filter(match)) {
                        seen.add(c.address)
                        let child = children.get(c.address)
                        if (!child) {
                            const img = new Gtk.Image({ hexpand: true, vexpand: true })
                            // Explicit false stops the image's expand flag propagating up and
                            // stretching the whole bar section.
                            const box = new Gtk.Box({ cssClasses: ["minimap-client"], hexpand: false, vexpand: false })
                            box.append(img)
                            fixed.put(box, 0, 0)
                            child = { box, img }
                            children.set(c.address, child)
                        }
                        const x = Math.max(0, (c.at[0] - mon.x - rl) * sx)
                        const y = Math.max(0, (c.at[1] - mon.y - rt) * sy)
                        const w = Math.max(4, Math.min(mapW - x, c.size[0] * sx))
                        const h = Math.max(4, Math.min(mapH - y, c.size[1] * sy))
                        child.box.set_size_request(Math.round(w), Math.round(h))
                        child.img.pixelSize = iconSize
                        child.img.gicon = gicon(appIcon(c.class))
                        child.img.visible = h >= iconSize + 2 && w >= iconSize + 2
                        child.box.cssClasses = [
                            "minimap-client",
                            c.address === s.activeAddress ? "focused" : "",
                            c.floating ? "floating" : "",
                        ]
                        child.box.tooltipText = c.title
                        fixed.move(child.box, Math.round(x), Math.round(y))
                    }

                    for (const [addr, child] of children) {
                        if (!seen.has(addr)) {
                            fixed.remove(child.box)
                            children.delete(addr)
                        }
                    }
                }

                update()
                onCleanup(hstate.subscribe(update))
                onCleanup(height.subscribe(update))
            }}
        />
    )
}

const plural = (n: number) => `${n} window${n === 1 ? "" : "s"}`

function WorkspaceButton({ id, monitor, height }: { id: number; monitor: string; height: Accessor<number> }) {
    const active = createComputed(() => monitorFor(hstate().monitors, monitor)?.activeWorkspace.id === id)
    const count = createComputed(() => hstate().clients.filter((c) => c.workspace.id === id).length)
    const classes = createComputed(() =>
        ["workspace", active() ? "active" : "", count() ? "occupied" : "empty"].join(" "),
    )
    const tooltip = count((n) => (n ? `Workspace ${id} · ${plural(n)}` : `Workspace ${id}`))
    // Empty, unfocused workspaces collapse to a numbered pill; the rest show a live minimap.
    const expanded = createComputed(() => active() || count() > 0)

    return (
        <button class={classes} tooltipText={tooltip} onClicked={() => dsp.focusWorkspace(id)}>
            <box>
                <With value={settings.bar.workspaceStyle.get}>
                    {(style) =>
                        style === "dots" ? (
                            <box class="workspace-dot" valign={Gtk.Align.CENTER} />
                        ) : style === "numbers" ? (
                            <label class="workspace-pill number" label={String(id)} />
                        ) : (
                            <box>
                                <overlay visible={expanded}>
                                    <Minimap monitor={monitor} height={height} match={(c) => c.workspace.id === id} />
                                    <label
                                        $type="overlay"
                                        class="workspace-number"
                                        label={String(id)}
                                        halign={Gtk.Align.START}
                                        valign={Gtk.Align.START}
                                        canTarget={false}
                                    />
                                </overlay>
                                <label class="workspace-pill" label={String(id)} visible={expanded((e) => !e)} />
                            </box>
                        )
                    }
                </With>
            </box>
        </button>
    )
}

function SpecialButton({ ws, monitor }: { ws: SpecialWorkspace; monitor: string }) {
    const full = `special:${ws.name}`
    const count = createComputed(() => hstate().clients.filter((c) => c.workspace.name === full).length)
    const active = createComputed(() => monitorFor(hstate().monitors, monitor)?.specialWorkspace?.name === full)
    const preview = createComputed(() => settings.bar.workspaceStyle() === "preview" && (count() > 0 || active()))

    return (
        <button
            class={createComputed(() =>
                ["workspace", "special", active() ? "active" : "", count() ? "occupied" : "empty"].join(" "),
            )}
            tooltipText={count((n) => `${ws.label} · ${plural(n)}`)}
            onClicked={() => dsp.toggleSpecial(ws.name)}
        >
            <box spacing={6}>
                <Icon name={ws.icon} size={16} />
                <box visible={preview}>
                    <Minimap
                        monitor={monitor}
                        match={(c) => c.workspace.name === full}
                        height={groupHeight((h) => h - 18)}
                    />
                </box>
            </box>
        </button>
    )
}

/** Dropdown with the workspaces that don't fit in the bar. */
function OverflowMenu({ ids, monitor, edge }: { ids: Accessor<number[]>; monitor: string; edge: Edge }) {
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
                                const windows = hstate((s) => s.clients.filter((c) => c.workspace.id === id))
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
                                                match={(c) => c.workspace.id === id}
                                            />
                                            <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER}>
                                                <label
                                                    class="list-title"
                                                    label={`Workspace ${id}`}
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

export default function Workspaces({ monitor, edge }: { monitor: string; edge: Edge }) {
    const { minWorkspaces, maxWorkspaces, overflow, workspaceStyle } = settings.bar

    /** Split into the bar's row(s) and the overflow menu. */
    const layout = createComputed(() => {
        const s = hstate()
        const occupied = new Set(s.clients.map((c) => c.workspace.id).filter((id) => id > 0))
        const set = new Set(occupied)
        for (const w of s.workspaces) if (w.id > 0) set.add(w.id)
        for (let i = 1; i <= minWorkspaces(); i++) set.add(i)
        const ids = [...set].sort((a, b) => a - b)
        const max = maxWorkspaces()

        if (ids.length <= max || overflow() === "all") return { first: ids, second: [], menu: [] }
        if (overflow() === "rows") {
            const half = Math.ceil(ids.length / 2)
            return { first: ids.slice(0, half), second: ids.slice(half), menu: [] }
        }
        // The focused workspace always stays in the bar, then the ones with windows.
        const active = monitorFor(s.monitors, monitor)?.activeWorkspace.id
        const rank = (id: number) => (id === active ? 0 : occupied.has(id) ? 1 : 2)
        const shown = new Set([...ids].sort((a, b) => rank(a) - rank(b) || a - b).slice(0, max))
        return { first: ids.filter((id) => shown.has(id)), second: [], menu: ids.filter((id) => !shown.has(id)) }
    })
    const twoRows = layout((l) => l.second.length > 0)
    const height = createComputed(() => (twoRows() ? Math.floor((groupHeight() - 2) / 2) - 2 : groupHeight() - 10))
    const button = (id: number) => <WorkspaceButton id={id} monitor={monitor} height={height} />

    return (
        <box
            class={createComputed(() => `bar-group workspaces ${workspaceStyle()} ${twoRows() ? "two-rows" : ""}`)}
            spacing={4}
            $={(self) => {
                const scroll = new Gtk.EventControllerScroll({
                    flags: Gtk.EventControllerScrollFlags.VERTICAL | Gtk.EventControllerScrollFlags.DISCRETE,
                })
                scroll.connect("scroll", (_, __, dy) => {
                    dsp.focusWorkspace(dy > 0 ? "e+1" : "e-1")
                    return true
                })
                self.add_controller(scroll)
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
            <box class="workspace-separator" visible={settings.bar.specialWorkspaces.get((s) => s.length > 0)} />
            <box spacing={4}>
                <For each={settings.bar.specialWorkspaces.get}>
                    {(ws) => <SpecialButton ws={ws} monitor={monitor} />}
                </For>
            </box>
        </box>
    )
}
