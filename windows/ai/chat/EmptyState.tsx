// What a new chat shows.
import { Gtk } from "ags/gtk4"
import { createComputed, For } from "gnim"
import { firstName } from "../../../shared/lib/util"
import { SavedChat } from "../../../shared/services/desktop/ai/history"
import { providerInfo } from "../../../shared/services/desktop/ai/providers"
import { settings } from "../../../shared/settings/options"
import { Icon } from "../../../shared/ui/Icon"
import { ChatRow } from "./HistoryPage"
import { chats, empty, send } from "./conversation"
import { setChatView } from "./view"

const SUGGESTIONS = [
    { icon: "terminal", text: "Explain what journalctl -b -p err shows" },
    { icon: "code", text: "Write a bash script that renames photos by their EXIF date" },
    { icon: "lightbulb", text: "Give me 3 ideas to make my Hyprland setup feel snappier" },
]

/** Earlier chats to offer before "Show all" */
const RECENT = 3

export function EmptyState() {
    return (
        <box
            class="ai-empty"
            orientation={Gtk.Orientation.VERTICAL}
            spacing={10}
            valign={Gtk.Align.CENTER}
            halign={Gtk.Align.CENTER}
            visible={empty}
        >
            <Icon name="smart_toy" size={48} class="ai-empty-icon" />
            <label class="ai-greeting" label={`Hi, ${firstName()}`} />
            <label
                class="ai-greeting-sub"
                label={settings.ai.provider.get((p) => `Ask ${providerInfo(p).name} anything`)}
            />
            <box orientation={Gtk.Orientation.VERTICAL} spacing={6} class="ai-suggestions">
                {SUGGESTIONS.map((s) => (
                    <button class="ai-chip" onClicked={() => send(s.text)}>
                        <box spacing={8}>
                            <Icon name={s.icon} size={16} />
                            <label label={s.text} wrap xalign={0} maxWidthChars={40} />
                        </box>
                    </button>
                ))}
            </box>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={2} class="ai-earlier" visible={chats((c) => c.length > 0)}>
                <box spacing={8}>
                    <label class="section-label" label="Your earlier chats" hexpand halign={Gtk.Align.START} />
                    <button class="ai-link" visible={chats((c) => c.length > RECENT)} onClicked={() => setChatView("history")}>
                        <label label={chats((c) => `Show all ${c.length}`)} />
                    </button>
                </box>
                <For each={createComputed(() => chats().slice(0, RECENT))}>
                    {(chat: SavedChat) => <ChatRow chat={chat} />}
                </For>
            </box>
        </box>
    )
}
