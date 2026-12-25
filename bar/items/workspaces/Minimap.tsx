// Small live preview of a workspace.
import { Gtk } from "ags/gtk4"
import { Accessor, onCleanup } from "gnim"
import { appIcon, gicon } from "../../../shared/lib/app-icons"
import { HClient, HMonitor, hstate } from "../../../shared/lib/hyprland"

export function monitorFor(monitors: HMonitor[], name: string) {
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
                const children = new Map<string, { box: Gtk.Box; img: Gtk.Image; look: string }>()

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
                            child = { box, img, look: "" }
                            children.set(c.address, child)
                        }
                        const x = Math.max(0, (c.at[0] - mon.x - rl) * sx)
                        const y = Math.max(0, (c.at[1] - mon.y - rt) * sy)
                        const w = Math.max(4, Math.min(mapW - x, c.size[0] * sx))
                        const h = Math.max(4, Math.min(mapH - y, c.size[1] * sy))
                        const [left, top, right, bottom] = [x < 2, y < 2, x + w > mapW - 2, y + h > mapH - 2]
                        const focused = c.address === s.activeAddress
                        const look = [x, y, w, h, iconSize, focused, c.floating, c.class, c.title].join()
                        if (child.look === look) continue
                        child.look = look
                        child.box.set_size_request(Math.round(w), Math.round(h))
                        child.img.pixelSize = iconSize
                        child.img.gicon = gicon(appIcon(c.class))
                        child.img.visible = h >= iconSize + 2 && w >= iconSize + 2
                        child.box.cssClasses = [
                            "minimap-client",
                            focused ? "focused" : "",
                            c.floating ? "floating" : "",
                            top && left ? "top-left" : "",
                            top && right ? "top-right" : "",
                            bottom && left ? "bottom-left" : "",
                            bottom && right ? "bottom-right" : "",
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
