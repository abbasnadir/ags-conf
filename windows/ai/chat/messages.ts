// Widgets of one message.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { ChatMessage } from "../../../shared/services/desktop/ai/history"
import { providerInfo } from "../../../shared/services/desktop/ai/providers"
import { ellipsize } from "../../../shared/lib/util"
import { settings } from "../../../shared/settings/options"
import { markdownBlocks } from "./blocks"
import { copyButton, makeIcon } from "./buttons"
import { thoughtsView } from "./thoughts"

const RENDER_INTERVAL = 50

export interface MessageView {
    msg: ChatMessage
    root: Gtk.Widget
    /** throttled re-render, for streaming */
    schedule(): void
    /** immediate re-render */
    render(): void
    /** only for answers */
    setPending?(pending: boolean): void
}

function userView(msg: ChatMessage): MessageView {
    const root = new Gtk.Box({ halign: Gtk.Align.END, cssClasses: ["ai-msg", "ai-msg-user"] })
    const label = new Gtk.Label({
        label: msg.content,
        wrap: true,
        wrapMode: 2,
        xalign: 0,
        selectable: true,
        maxWidthChars: 48,
        cssClasses: ["ai-user-text"],
    })
    root.append(label)
    const render = () => label.set_label(msg.content)
    return { msg, root, render, schedule: render }
}

function assistantView(msg: ChatMessage): MessageView {
    const info = providerInfo(msg.provider ?? settings.ai.provider.peek())
    const root = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        cssClasses: ["ai-msg", "ai-msg-assistant"],
        spacing: 6,
        hexpand: true,
    })

    const header = new Gtk.Box({ spacing: 6, cssClasses: ["ai-msg-header"] })
    header.append(makeIcon(info.icon, 16))
    header.append(
        new Gtk.Label({
            label: msg.model ? `${info.name} · ${msg.model}` : info.name,
            cssClasses: ["ai-msg-name"],
            xalign: 0,
            hexpand: true,
            ellipsize: 3,
        }),
    )
    header.append(copyButton(() => msg.content, false))
    root.append(header)

    const thoughts = thoughtsView(msg)
    root.append(thoughts.root)

    const content = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 8, cssClasses: ["ai-msg-content"] })
    root.append(content)

    const thinking = new Gtk.Label({ label: "Thinking…", xalign: 0, cssClasses: ["ai-thinking"], visible: false })
    root.append(thinking)

    const renderContent = markdownBlocks(content)
    let timer: number | null = null
    let errorLabel: Gtk.Label | null = null
    let streaming = false

    const updateClasses = () =>
        root.set_css_classes([
            "ai-msg",
            "ai-msg-assistant",
            ...(msg.error ? ["error"] : []),
            ...(streaming ? ["streaming"] : []),
        ])

    const render = () => {
        if (timer !== null) {
            GLib.source_remove(timer)
            timer = null
        }
        updateClasses()
        thoughts.render()

        if (msg.error) {
            renderContent("")
            if (!errorLabel) {
                errorLabel = new Gtk.Label({
                    wrap: true,
                    wrapMode: 2,
                    xalign: 0,
                    selectable: true,
                    cssClasses: ["ai-error-text"],
                })
                content.append(errorLabel)
            }
            // It can be anything that the server sends.
            errorLabel.label = ellipsize(msg.content.split("\n").slice(0, 20).join("\n"), 1000)
            return
        }
        if (errorLabel) {
            content.remove(errorLabel)
            errorLabel = null
        }

        renderContent(msg.content)
    }

    const schedule = () => {
        if (timer !== null) return
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, RENDER_INTERVAL + (msg.content.length + (msg.thoughts?.length ?? 0)) / 100, () => {
            timer = null
            render()
            return GLib.SOURCE_REMOVE
        })
    }

    root.connect("destroy", () => {
        if (timer !== null) GLib.source_remove(timer)
        timer = null
    })

    const setPending = (pending: boolean) => {
        const hasThoughts = !!msg.thoughts?.trim() && settings.ai.showThoughts.peek()
        thinking.visible = pending && msg.content === "" && !hasThoughts
        thoughts.setLive(pending && msg.content === "" && hasThoughts)
        streaming = pending
        updateClasses()
    }

    render()
    return { msg, root, render, schedule, setPending }
}

export function messageView(msg: ChatMessage) {
    return msg.role === "user" ? userView(msg) : assistantView(msg)
}
