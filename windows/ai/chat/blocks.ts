// Shows Markdown as text and code blocks.
import { Gtk } from "ags/gtk4"
import { openLink } from "../../../shared/lib/tools"
import { copyButton } from "./buttons"
import { renderMarkdown, rgbaToHex } from "./markdown"

function openUri(uri: string) {
    openLink(uri)
    return true
}

// ---------------------------------------------------------------- message widgets

type BlockView =
    | { type: "text"; widget: Gtk.Label }
    | { type: "code"; widget: Gtk.Box; lang: Gtk.Label; text: Gtk.Label; code: { value: string } }

function textBlock(markup: string): BlockView {
    const label = new Gtk.Label({
        useMarkup: true,
        wrap: true,
        wrapMode: 2 /* WORD_CHAR */,
        xalign: 0,
        selectable: true,
        hexpand: true,
        halign: Gtk.Align.FILL,
        cssClasses: ["ai-md"],
    })
    label.set_markup(markup)
    label.connect("activate-link", (_l, uri: string) => openUri(uri))
    return { type: "text", widget: label }
}

function codeBlock(lang: string, code: string): BlockView {
    const ref = { value: code }
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, cssClasses: ["ai-code"] })
    const header = new Gtk.Box({ cssClasses: ["ai-code-header"], spacing: 6 })
    const langLabel = new Gtk.Label({
        label: lang || "code",
        cssClasses: ["ai-code-lang"],
        hexpand: true,
        xalign: 0,
    })
    header.append(langLabel)
    header.append(copyButton(() => ref.value, true))
    const text = new Gtk.Label({
        label: code,
        xalign: 0,
        yalign: 0,
        selectable: true,
        cssClasses: ["ai-code-text"],
    })
    const scroll = new Gtk.ScrolledWindow({
        hscrollbarPolicy: Gtk.PolicyType.AUTOMATIC,
        vscrollbarPolicy: Gtk.PolicyType.NEVER,
        propagateNaturalHeight: true,
        cssClasses: ["ai-code-scroll"],
        child: text,
    })
    box.append(header)
    box.append(scroll)
    return { type: "code", widget: box, lang: langLabel, text, code: ref }
}

/** Renders Markdown into a box, only touching the blocks that changed since the last call. */
export function markdownBlocks(box: Gtk.Box) {
    let blocks: BlockView[] = []
    return (source: string) => {
        const c = box.get_color()
        const next = renderMarkdown(source, { codeBg: rgbaToHex(c.red, c.green, c.blue) })
        let i = 0
        for (; i < next.length; i++) {
            const b = next[i]
            const cur = blocks[i]
            if (cur && cur.type === b.type) {
                if (cur.type === "text" && b.type === "text") {
                    if (cur.widget.label !== b.markup) cur.widget.set_markup(b.markup)
                } else if (cur.type === "code" && b.type === "code") {
                    if (cur.code.value !== b.code) {
                        cur.code.value = b.code
                        cur.text.label = b.code
                    }
                    const lang = b.lang || "code"
                    if (cur.lang.label !== lang) cur.lang.label = lang
                }
                continue
            }
            for (const stale of blocks.splice(i)) box.remove(stale.widget)
            for (; i < next.length; i++) {
                const nb = next[i]
                const view = nb.type === "text" ? textBlock(nb.markup) : codeBlock(nb.lang, nb.code)
                blocks.push(view)
                box.append(view.widget)
            }
            break
        }
        for (const stale of blocks.splice(next.length)) box.remove(stale.widget)
    }
}
