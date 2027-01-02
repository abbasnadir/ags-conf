// Rounds the corners of the screen.
import app from "ags/gtk4/app"
import { Gtk, Gdk, Astal } from "ags/gtk4"
import Cairo from "cairo"
import { createComputed, onCleanup } from "gnim"
import { chargeFill, ChargeStop } from "../../shared/services/look/css/charge"
import { BARS, hasBar } from "../../shared/settings/bar"
import { settings } from "../../shared/settings/options"
import { clickThrough } from "../../shared/ui/Popup"

type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right"

/** The battery color of the bar, continued below it. `barWidth` is that of the whole bar. */
function chargePattern(stops: ChargeStop[], corner: Corner, r: number, barWidth: number) {
    const start = corner.endsWith("left") ? 0 : r - barWidth
    const pattern = new Cairo.LinearGradient(start, 0, start + barWidth, 0)
    for (const [at, color, alpha, px = 0] of stops) {
        const c = new Gdk.RGBA()
        c.parse(color)
        pattern.addColorStopRGBA(Math.max(0, at + px / barWidth), c.red, c.green, c.blue, alpha)
    }
    return pattern
}

function draw(corner: Corner, fill: () => ChargeStop[] | null, barWidth: () => number) {
    return (area: Gtk.DrawingArea, cr: any, w: number, h: number) => {
        const c = area.get_color()
        cr.setSourceRGBA(c.red, c.green, c.blue, c.alpha)
        const r = Math.min(w, h)
        // fill the square, then cut out a quarter circle facing the screen centre
        switch (corner) {
            case "top-left":
                cr.moveTo(0, 0)
                cr.lineTo(r, 0)
                cr.arcNegative(r, r, r, (3 * Math.PI) / 2, Math.PI)
                break
            case "top-right":
                cr.moveTo(r, 0)
                cr.lineTo(r, r)
                cr.arcNegative(0, r, r, 0, (3 * Math.PI) / 2)
                break
            case "bottom-left":
                cr.moveTo(0, r)
                cr.lineTo(0, 0)
                cr.arcNegative(r, 0, r, Math.PI, Math.PI / 2)
                break
            case "bottom-right":
                cr.moveTo(r, r)
                cr.lineTo(0, r)
                cr.arcNegative(0, 0, r, Math.PI / 2, 0)
                break
        }
        cr.closePath()
        const charge = fill()
        if (!charge) return cr.fill()
        cr.fillPreserve()
        cr.setSource(chargePattern(charge, corner, r, barWidth()))
        cr.fill()
    }
}

function CornerWindow({ gdkmonitor, corner }: { gdkmonitor: Gdk.Monitor; corner: Corner }) {
    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
    const anchor =
        (corner.startsWith("top") ? TOP : BOTTOM) | (corner.endsWith("left") ? LEFT : RIGHT)
    const r = settings.corners.radius.get
    // Corners hang off a full-width bar; without one they round off the screen itself.
    const edge = corner.startsWith("top") ? "top" : "bottom"
    const onBar = createComputed(() => BARS[edge].style() === "full" && hasBar(edge)())
    const charge = chargeFill(edge)

    return (
        <window
            visible={settings.corners.enabled.get}
            name={`corner-${corner}-${gdkmonitor.get_connector()}`}
            namespace="ags-corner"
            class="corner-window"
            gdkmonitor={gdkmonitor}
            application={app}
            layer={Astal.Layer.TOP}
            exclusivity={onBar((b) => (b ? Astal.Exclusivity.NORMAL : Astal.Exclusivity.IGNORE))}
            keymode={Astal.Keymode.NONE}
            anchor={anchor}
            $={clickThrough}
        >
            <drawingarea
                class={onBar((b) => `corner ${b ? `corner-bar ${edge} ${corner.split("-")[1]}` : "corner-screen"}`)}
                widthRequest={r}
                heightRequest={r}
                $={(self) => {
                    self.set_draw_func(draw(corner, () => (onBar.peek() ? charge.peek() : null), () => gdkmonitor.geometry.width))
                    onCleanup(charge.subscribe(() => self.queue_draw()))
                }}
            />
        </window>
    )
}

export default function Corners({ gdkmonitor }: { gdkmonitor: Gdk.Monitor }) {
    return [
        <CornerWindow gdkmonitor={gdkmonitor} corner="top-left" />,
        <CornerWindow gdkmonitor={gdkmonitor} corner="top-right" />,
        <CornerWindow gdkmonitor={gdkmonitor} corner="bottom-left" />,
        <CornerWindow gdkmonitor={gdkmonitor} corner="bottom-right" />,
    ]
}
