// Picks any color: a field with all shades of a hue, the hue below it, the hex value, or a color from the screen.
import { Gtk } from "ags/gtk4"
import Cairo from "cairo"
import { Accessor, createState, onCleanup } from "gnim"
import { hexToHsv, Hsv, hsvToHex, parseHex } from "../../../shared/lib/color"
import { runTool } from "../../../shared/lib/tools"
import { clamp, debounce, timeout } from "../../../shared/lib/util"
import { closePopup, openPopup } from "../../../shared/services/popups"
import { Icon } from "../../../shared/ui/Icon"
import { currentPlace } from "../nav"

/** Radius of the ring around the picked shade */
const RING = 8

function drawShades(cr: any, w: number, h: number, { h: hue, s, v }: Hsv) {
    const layer = (x: number, y: number, from: number[], to: number[]) => {
        const gradient = new Cairo.LinearGradient(0, 0, x, y)
        gradient.addColorStopRGBA(0, from[0], from[1], from[2], from[3])
        gradient.addColorStopRGBA(1, to[0], to[1], to[2], to[3])
        cr.setSource(gradient)
        cr.paint()
    }
    const pure = parseInt(hsvToHex({ h: hue, s: 1, v: 1 }).slice(1), 16)
    layer(w, 0, [1, 1, 1, 1], [(pure >> 16) / 255, ((pure >> 8) & 255) / 255, (pure & 255) / 255, 1])
    layer(0, h, [0, 0, 0, 0], [0, 0, 0, 1])
    const [x, y] = [clamp(s * w, RING + 2, w - RING - 2), clamp((1 - v) * h, RING + 2, h - RING - 2)]
    for (const [width, grey] of [[4, 0], [2, 1]]) {
        cr.arc(x, y, RING, 0, 2 * Math.PI)
        cr.setSourceRGBA(grey, grey, grey, grey ? 1 : 0.5)
        cr.setLineWidth(width)
        cr.stroke()
    }
}

/** `color` is a hex value, also while none is picked yet. */
export function ColorPicker({
    color,
    onPick,
    children,
}: {
    color: Accessor<string>
    onPick: (hex: string) => void
    /** shown next to the hex value */
    children?: JSX.Element | JSX.Element[]
}) {
    const [hsv, setHsv] = createState<Hsv>(hexToHsv(color.peek()))
    // Hue and saturation stay while dragging through grey or black, where the hex value loses them.
    onCleanup(color.subscribe(() => hsvToHex(hsv.peek()) !== color.peek() && setHsv(hexToHsv(color.peek()))))

    const commit = debounce(25, onPick)
    const change = (part: Partial<Hsv>) => {
        setHsv({ ...hsv.peek(), ...part })
        commit(hsvToHex(hsv.peek()))
    }
    const fromScreen = () => {
        closePopup("settings")
        timeout(350, () => {
            runTool("picker")
                .then((out) => {
                    const hex = parseHex(out.trim().split("\n").pop() ?? "")
                    if (hex) onPick(hex)
                })
                .finally(() => openPopup("settings", currentPlace()))
        })
    }

    const setupShades = (area: Gtk.DrawingArea) => {
        area.set_draw_func((_, cr, w, h) => drawShades(cr, w, h, hsv.peek()))
        onCleanup(hsv.subscribe(() => area.queue_draw()))
        const move = (x: number, y: number) =>
            change({ s: clamp(x / area.get_width(), 0, 1), v: 1 - clamp(y / area.get_height(), 0, 1) })
        const drag = new Gtk.GestureDrag()
        let from = [0, 0]
        drag.connect("drag-begin", (_, x, y) => {
            drag.set_state(Gtk.EventSequenceState.CLAIMED)
            from = [x, y]
            move(x, y)
        })
        drag.connect("drag-update", (_, dx, dy) => move(from[0] + dx, from[1] + dy))
        area.add_controller(drag)
    }

    return (
        <box class="color-picker" orientation={Gtk.Orientation.VERTICAL} spacing={10}>
            <drawingarea class="color-shades" hexpand heightRequest={150} overflow={Gtk.Overflow.HIDDEN} $={setupShades} />
            <slider
                class="color-slider hue"
                tooltipText="Hue"
                hexpand
                min={0}
                max={359}
                value={hsv((c) => c.h)}
                onChangeValue={(_s, _scroll, v) => (change({ h: clamp(v, 0, 359) }), true)}
            />
            <box spacing={8}>
                <box class="color-preview" css={hsv((c) => `background-color: ${hsvToHex(c)};`)} valign={Gtk.Align.CENTER} />
                <entry
                    widthChars={9}
                    valign={Gtk.Align.CENTER}
                    text={color}
                    tooltipText="Hex color, Enter to apply"
                    onActivate={(self) => {
                        const hex = parseHex(self.text)
                        if (hex) onPick(hex)
                        else self.text = color.peek()
                    }}
                />
                <button class="icon-button" valign={Gtk.Align.CENTER} tooltipText="Pick from the screen" onClicked={fromScreen}>
                    <Icon name="colorize" size={20} />
                </button>
                <box hexpand />
                {children as JSX.Element}
            </box>
        </box>
    )
}
