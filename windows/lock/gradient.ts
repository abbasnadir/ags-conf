// hyprlock has no gradients for the background, so they become a picture.
import GdkPixbuf from "gi://GdkPixbuf"
import GLib from "gi://GLib"

const WIDTH = 512
const HEIGHT = 288

const channels = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))

/** From top to bottom. Returns the path. */
export function gradientPicture(from: string, to: string, path: string) {
    const [a, b] = [channels(from), channels(to)]
    const pixels = new Uint8Array(WIDTH * HEIGHT * 3)
    for (let y = 0; y < HEIGHT; y++) {
        const color = a.map((v, i) => Math.round(v + ((b[i] - v) * y) / (HEIGHT - 1)))
        for (let x = 0; x < WIDTH; x++) pixels.set(color, (y * WIDTH + x) * 3)
    }
    const { RGB } = GdkPixbuf.Colorspace
    GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(pixels), RGB, false, 8, WIDTH, HEIGHT, WIDTH * 3).savev(path, "png", [], [])
    return path
}
