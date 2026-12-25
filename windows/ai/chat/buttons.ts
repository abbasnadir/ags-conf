// Small widgets for messages. These are built outside JSX, because messages change while they arrive.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { copyToClipboard } from "../../../shared/lib/clipboard"

/** Imperative counterpart of `Icon` in shared/ui, for widgets built outside JSX. */
export function makeIcon(name: string, size: 16 | 18 = 18) {
    return new Gtk.Label({ label: name, cssClasses: ["icon", `ai-icon-${size}`] })
}

/** Button that copies text and briefly shows a check mark. */
export function copyButton(getText: () => string, withLabel: boolean) {
    const icon = makeIcon("content_copy", 16)
    const box = new Gtk.Box({ spacing: 4 })
    box.append(icon)
    if (withLabel) box.append(new Gtk.Label({ label: "Copy" }))
    const btn = new Gtk.Button({
        cssClasses: withLabel ? ["ai-code-copy"] : ["icon-button", "small", "ai-msg-action"],
        tooltipText: "Copy",
        child: box,
        valign: Gtk.Align.CENTER,
    })
    let reset: number | null = null
    btn.connect("clicked", () => {
        copyToClipboard(getText())
        icon.label = "check"
        if (reset !== null) GLib.source_remove(reset)
        reset = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1200, () => {
            icon.label = "content_copy"
            reset = null
            return GLib.SOURCE_REMOVE
        })
    })
    btn.connect("destroy", () => {
        if (reset !== null) GLib.source_remove(reset)
        reset = null
    })
    return btn
}
