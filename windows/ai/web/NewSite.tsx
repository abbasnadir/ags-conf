// Asks before a chatbot is opened that wasn't used before, see config.ts.
import { Gtk } from "ags/gtk4"
import { Accessor } from "gnim"
import Pango from "gi://Pango"
import { question } from "../../../shared/lib/questions"
import { siteOf } from "./config"

/** `url` is the page that waits, "" = none */
export function NewSite({ url, onOpen, onRemove }: { url: Accessor<string>; onOpen: () => void; onRemove: () => void }) {
    return (
        <box class="ai-settings-card" orientation={Gtk.Orientation.VERTICAL} spacing={8} visible={url((u) => u !== "")} $={question}>
            <label class="ai-settings-title" label="Open this website?" halign={Gtk.Align.START} />
            <label label={url(siteOf)} xalign={0} wrap wrapMode={Pango.WrapMode.WORD_CHAR} selectable />
            <label
                class="ai-settings-hint"
                label="You haven't opened this website here before. Check the address before you log in, because a fake page can look real."
                xalign={0}
                wrap
            />
            <box spacing={6} halign={Gtk.Align.END}>
                <button class="pill-button" onClicked={onRemove}>
                    <label label="Remove" />
                </button>
                <button class="pill-button" onClicked={onOpen}>
                    <label label="Open" />
                </button>
            </box>
        </box>
    )
}
