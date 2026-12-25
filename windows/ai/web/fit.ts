// Shrinks pages that are wider than the chat, such as some login pages, so nothing is cut off.
import GLib from "gi://GLib"
import { clamp, debounce } from "../../../shared/lib/util"
import { WebKitNS, WebView } from "./webkit"

/** Smaller than this can't be read. */
const MIN_ZOOM = 0.5

/**
 * Width the page needs and width it has. Pages that hide what sticks out often have decoration there,
 * so for those only text and controls count that begin inside the view.
 */
const MEASURE = `(() => {
    const root = document.documentElement, have = root.clientWidth
    let need = root.scrollWidth
    const hides = [root, document.body].some((e) => e && /hidden|clip/.test(getComputedStyle(e).overflowX))
    if (need > have && hides) {
        need = have
        for (const e of document.querySelectorAll("form, input, button, h1, h2, p")) {
            const r = e.getBoundingClientRect()
            if (r.height && r.left >= 0 && r.left < have) need = Math.max(need, r.right)
        }
    }
    return need + " " + have
})()`

export function fitPages(W: WebKitNS, view: WebView) {
    let tries = 0
    let width = 0

    const measure = () => {
        if (!view.get_mapped()) return
        view.evaluate_javascript(MEASURE, -1, "ags-fit", null, null, (_v, res) => {
            let need = 0
            let have = 0
            try {
                ;[need, have] = view.evaluate_javascript_finish(res).to_string().split(" ").map(Number)
            } catch {
                return // the page is gone already
            }
            if (!(need > have + 2) || view.zoom_level <= MIN_ZOOM || tries >= 4) return
            tries++
            view.zoom_level = clamp((view.zoom_level * have) / need, MIN_ZOOM, 1)
            // With more room the page may choose another, wider layout.
            later()
        })
    }
    const later = debounce(300, measure)

    const restart = () => {
        tries = 0
        view.zoom_level = 1
        later()
    }

    view.connect("load-changed", (_v, event) => {
        if (event === W.LoadEvent.COMMITTED) restart()
        else if (event === W.LoadEvent.FINISHED) {
            later()
            // Many pages build themselves after loading.
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => (measure(), GLib.SOURCE_REMOVE))
        }
    })
    // Also changes when a page switches to another view without loading.
    view.connect("notify::uri", () => later())

    // To call when the chat got another size.
    return debounce(300, () => {
        const now = view.get_width()
        if (now && now !== width) {
            width = now
            restart()
        }
    })
}
