// Asks before anything is sent to a server that wasn't used before, see shared/services/desktop/ai/servers.ts.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import Pango from "gi://Pango"
import { question } from "../../../shared/lib/questions"
import { DEFAULT_URLS } from "../../../shared/services/desktop/ai/providers"
import { allowServer, serverOf } from "../../../shared/services/desktop/ai/servers"
import { settings } from "../../../shared/settings/options"
import { baseUrlFor, serverAllowed, setBaseUrl } from "./model"

const address = createComputed(() => baseUrlFor(settings.ai.provider()))

function useDefault() {
    const provider = settings.ai.provider.peek()
    if (provider !== "openai" && provider !== "ollama") return
    setBaseUrl(provider, DEFAULT_URLS[provider])
    allowServer(provider, DEFAULT_URLS[provider])
}

export function NewServer() {
    return (
        <box class="ai-settings-card" orientation={Gtk.Orientation.VERTICAL} spacing={8} visible={serverAllowed((ok) => !ok)} $={question}>
            <label class="ai-settings-title" label="Send your chats to this server?" halign={Gtk.Align.START} />
            <label label={address((a) => serverOf(a) ?? a)} xalign={0} wrap wrapMode={Pango.WrapMode.WORD_CHAR} selectable />
            <label
                class="ai-settings-hint"
                label="It gets everything in this chat, and the API key if you saved one for this service. Only allow it if you know it."
                xalign={0}
                wrap
            />
            <box spacing={6} halign={Gtk.Align.END}>
                <button class="pill-button" onClicked={useDefault}>
                    <label label="Use the default" />
                </button>
                <button class="pill-button" onClicked={() => allowServer(settings.ai.provider.peek(), address.peek())}>
                    <label label="Allow" />
                </button>
            </box>
        </box>
    )
}
