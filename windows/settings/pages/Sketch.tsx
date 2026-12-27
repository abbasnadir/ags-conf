// A small drawing of the screen that shows where something is.
import { Gdk, Gtk } from "ags/gtk4"
import { Accessor, onCleanup } from "gnim"
import { palette } from "../../../shared/services/look/palette"

/** A box on the screen, in parts of its width and height */
export type Shape = {
    x: number
    y: number
    w: number
    h: number
    /** 1 = round ends, otherwise corners are only a bit round */
    r?: number
    /** from the palette, the accent color without it */
    color?: string
}

const WIDTH = 144
const HEIGHT = 90

function rounded(cr: any, x: number, y: number, w: number, h: number, radius: number) {
    const r = Math.min(radius, w / 2, h / 2)
    cr.newSubPath()
    cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0)
    cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2)
    cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI)
    cr.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI)
    cr.closePath()
}

/** `shapes` stand out, `faint` ones are only there to recognize the place. */
export function Sketch({ shapes, faint = [] }: { shapes: Shape[] | Accessor<Shape[]>; faint?: Shape[] }) {
    const draw = (_: Gtk.DrawingArea, cr: any, w: number, h: number) => {
        const colors = palette.peek()
        const use = (role: string, alpha: number) => {
            const c = new Gdk.RGBA()
            c.parse(colors[role] ?? "#888888")
            cr.setSourceRGBA(c.red, c.green, c.blue, alpha)
        }
        const fill = ({ x, y, w: width, h: height, r }: Shape) => {
            rounded(cr, x * w, y * h, width * w, height * h, r ? 99 : 5)
            cr.fill()
        }
        rounded(cr, 1, 1, w - 2, h - 2, 11)
        use("on_surface", 0.07)
        cr.fillPreserve()
        use("on_surface", 0.35)
        cr.setLineWidth(1.5)
        cr.stroke()
        for (const shape of faint) {
            use("on_surface", 0.18)
            fill(shape)
        }
        for (const shape of shapes instanceof Accessor ? shapes.peek() : shapes) {
            use(shape.color ?? "primary", 1)
            fill(shape)
        }
    }
    return (
        <drawingarea
            widthRequest={WIDTH}
            heightRequest={HEIGHT}
            $={(self) => {
                self.set_draw_func(draw)
                onCleanup(palette.subscribe(() => self.queue_draw()))
                if (shapes instanceof Accessor) onCleanup(shapes.subscribe(() => self.queue_draw()))
            }}
        />
    )
}
