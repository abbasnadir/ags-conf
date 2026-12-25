// The foldable thoughts above an answer.
import { Gtk } from "ags/gtk4"
import { ChatMessage } from "../../../shared/services/desktop/ai/history"
import { animated } from "../../../shared/settings/animations"
import { settings } from "../../../shared/settings/options"
import { markdownBlocks } from "./blocks"
import { makeIcon } from "./buttons"

/** Collapsible reasoning. Opens while the model is thinking and folds away once it answers. */
export function thoughtsView(msg: ChatMessage) {
    const root = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        cssClasses: ["ai-thoughts"],
        visible: false,
    })
    const title = new Gtk.Label({ xalign: 0, hexpand: true, cssClasses: ["ai-thoughts-title"] })
    const chevron = makeIcon("expand_more", 18)
    const headerBox = new Gtk.Box({ spacing: 6 })
    headerBox.append(makeIcon("neurology", 18))
    headerBox.append(title)
    headerBox.append(chevron)
    const header = new Gtk.Button({ child: headerBox, cssClasses: ["ai-thoughts-header"] })

    const content = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 6,
        cssClasses: ["ai-thoughts-content"],
    })
    const scroll = new Gtk.ScrolledWindow({
        hscrollbarPolicy: Gtk.PolicyType.NEVER,
        propagateNaturalHeight: true,
        maxContentHeight: 220,
        child: content,
    })
    const revealer = new Gtk.Revealer({ child: scroll, transitionDuration: animated(180).peek() })
    root.append(header)
    root.append(revealer)

    const renderContent = markdownBlocks(content)
    let live = false
    let open = false
    let follow = true
    const adj = scroll.vadjustment
    adj.connect("changed", () => {
        if (live && follow) adj.value = adj.upper - adj.page_size
    })
    adj.connect("value-changed", () => {
        follow = adj.value >= adj.upper - adj.page_size - 24
    })

    const render = () => {
        root.visible = !!msg.thoughts?.trim() && settings.ai.showThoughts.peek()
        if (!root.visible) return
        const secs = Math.max(1, Math.round((msg.thoughtMs ?? 0) / 1000))
        title.label = live ? "Thinking…" : msg.thoughtMs ? `Thought for ${secs}s` : "Thoughts"
        if (open) renderContent(msg.thoughts!.trim())
    }
    const setOpen = (value: boolean) => {
        open = value
        render()
        revealer.revealChild = value
        chevron.label = value ? "expand_less" : "expand_more"
    }
    header.connect("clicked", () => setOpen(!open))

    return {
        root,
        render,
        setLive(value: boolean) {
            if (live === value) return
            live = value
            if (live) root.add_css_class("live")
            else root.remove_css_class("live")
            setOpen(live)
        },
    }
}
