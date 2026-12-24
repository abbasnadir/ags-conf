import { Gtk } from "ags/gtk4"
import { For, createComputed, onCleanup } from "gnim"
import { hstate, dsp, HClient, HMonitor } from "../../lib/hypr"
import { settings, SpecialWorkspace } from "../../lib/settings"
import { appIcon, gicon, Icon } from "../../lib/icons"

const MINIMAP_W = 54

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
    width = MINIMAP_W,
    iconSize = 12,
}: {
    match: (c: HClient) => boolean
    monitor: string
    width?: number
    iconSize?: number
}) {
    const mon0 = monitorFor(hstate.peek().monitors, monitor)
    const ratio = mon0 ? mon0.height / mon0.width : 9 / 16
    const height = Math.round(width * ratio)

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
                    // reserved area (bar) excluded so tiled windows fill the preview
                    const [rl, rt, rr, rb] = mon.reserved ?? [0, 0, 0, 0]
                    const mw = mon.width / mon.scale - rl - rr
                    const mh = mon.height / mon.scale - rt - rb
                    const sx = width / mw
                    const sy = height / mh
                    const seen = new Set<string>()

                    for (const c of s.clients.filter(match)) {
                        seen.add(c.address)
                        let child = children.get(c.address)
                        if (!child) {
                            const img = new Gtk.Image({ pixelSize: iconSize, hexpand: true, vexpand: true })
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
                        const w = Math.max(4, Math.min(width - x, c.size[0] * sx))
                        const h = Math.max(4, Math.min(height - y, c.size[1] * sy))
                        child.box.set_size_request(Math.round(w), Math.round(h))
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
            }}
        />
    )
}

function WorkspaceButton({ id, monitor }: { id: number; monitor: string }) {
    const active = createComputed(() => monitorFor(hstate().monitors, monitor)?.activeWorkspace.id === id)
    const count = createComputed(() => hstate().clients.filter((c) => c.workspace.id === id).length)
    const classes = createComputed(() =>
        ["workspace", active() ? "active" : "", count() ? "occupied" : "empty"].join(" "),
    )
    const tooltip = createComputed(() =>
        count() ? `Workspace ${id} · ${count()} window${count() === 1 ? "" : "s"}` : `Workspace ${id}`,
    )

    if (!settings.bar.minimap.peek()) {
        return (
            <button class={classes} tooltipText={tooltip} onClicked={() => dsp.focusWorkspace(id)}>
                <box class="workspace-dot" valign={Gtk.Align.CENTER} />
            </button>
        )
    }

    // Empty, unfocused workspaces collapse to a numbered pill; the rest show a live minimap.
    const expanded = createComputed(() => active() || count() > 0)

    return (
        <button class={classes} tooltipText={tooltip} onClicked={() => dsp.focusWorkspace(id)}>
            <box>
                <overlay visible={expanded}>
                    <Minimap monitor={monitor} match={(c) => c.workspace.id === id} />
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
        </button>
    )
}

function SpecialButton({ ws, monitor }: { ws: SpecialWorkspace; monitor: string }) {
    const full = `special:${ws.name}`
    const classes = createComputed(() => {
        const s = hstate()
        const mon = monitorFor(s.monitors, monitor)
        const active = mon?.specialWorkspace?.name === full
        const count = s.clients.filter((c) => c.workspace.name === full).length
        return ["workspace", "special", active ? "active" : "", count ? "occupied" : "empty"].join(" ")
    })
    const count = createComputed(() => hstate().clients.filter((c) => c.workspace.name === full).length)

    return (
        <button
            class={classes}
            tooltipText={createComputed(() => `${ws.label} · ${count()} window${count() === 1 ? "" : "s"}`)}
            onClicked={() => dsp.toggleSpecial(ws.name)}
        >
            <box spacing={6}>
                <Icon name={ws.icon} size={16} />
                <box visible={createComputed(() => count() > 0 || classes().includes("active"))}>
                    <Minimap monitor={monitor} match={(c) => c.workspace.name === full} width={40} iconSize={10} />
                </box>
            </box>
        </button>
    )
}

export default function Workspaces({ monitor }: { monitor: string }) {
    const ids = createComputed(() => {
        const s = hstate()
        const set = new Set<number>()
        for (const w of s.workspaces) if (w.id > 0) set.add(w.id)
        for (const c of s.clients) if (c.workspace.id > 0) set.add(c.workspace.id)
        for (let i = 1; i <= settings.bar.minWorkspaces(); i++) set.add(i)
        return [...set].sort((a, b) => a - b)
    })

    return (
        <box
            class="bar-group workspaces"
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
            <box spacing={4}>
                <For each={ids}>{(id) => <WorkspaceButton id={id} monitor={monitor} />}</For>
            </box>
            <box class="workspace-separator" />
            <For each={settings.bar.specialWorkspaces.get}>
                {(ws) => <SpecialButton ws={ws} monitor={monitor} />}
            </For>
        </box>
    )
}
