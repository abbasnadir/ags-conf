// List of all saved chats.
import { Gtk } from "ags/gtk4"
import { createState, For, onCleanup } from "gnim"
import { relativeTime } from "../../../shared/lib/util"
import { SavedChat } from "../../../shared/services/desktop/ai/history"
import { shortTime } from "../../../shared/settings/clock"
import { settings } from "../../../shared/settings/options"
import { Icon } from "../../../shared/ui/Icon"
import { chats, newChat, openChat, refreshChats, removeChat } from "./conversation"
import { chatView, setChatView } from "./view"

export function ChatRow({ chat, onDelete }: { chat: SavedChat; onDelete?: () => void }) {
    // The first click asks, because deleted chats can't come back.
    const [asking, setAsking] = createState(false)
    return (
        <box class={settings.ai.chat.get((id) => `ai-chat-row ${id === chat.id ? "active" : ""}`)} spacing={4}>
            <button class="ai-chat-open" hexpand tooltipText={chat.title.slice(0, 300)} onClicked={() => openChat(chat.id)}>
                <box spacing={10}>
                    <label label={chat.title} ellipsize={3} hexpand xalign={0} maxWidthChars={1} />
                    <label class="hint" label={relativeTime(chat.updated, shortTime())} />
                </box>
            </button>
            {onDelete && (
                <button
                    class={asking((a) => `icon-button small ${a ? "confirm" : ""}`)}
                    valign={Gtk.Align.CENTER}
                    tooltipText={asking((a) => (a ? "Click again to delete this chat forever" : "Delete"))}
                    onClicked={() => (asking.peek() ? onDelete() : setAsking(true))}
                    $={(self) => {
                        const motion = new Gtk.EventControllerMotion()
                        motion.connect("leave", () => setAsking(false))
                        self.add_controller(motion)
                    }}
                >
                    <Icon name={asking((a) => (a ? "delete_forever" : "delete"))} size={18} />
                </button>
            )}
        </box>
    )
}

export function HistoryPage() {
    onCleanup(chatView.subscribe(() => chatView.peek() === "history" && refreshChats()))
    return (
        <box class="ai-settings" orientation={Gtk.Orientation.VERTICAL} spacing={10}>
            <box spacing={8}>
                <button class="icon-button" tooltipText="Back to the chat" onClicked={() => setChatView("chat")}>
                    <Icon name="arrow_back" size={20} />
                </button>
                <label class="ai-settings-heading" label="Your chats" halign={Gtk.Align.START} hexpand />
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={newChat}>
                    <box spacing={6}>
                        <Icon name="add_comment" size={16} />
                        <label label="New chat" />
                    </box>
                </button>
            </box>
            <label class="ai-settings-hint" label="Your chats are only saved on this PC." xalign={0} wrap />
            <label class="dim empty-label" label="No chats yet" vexpand visible={chats((c) => c.length === 0)} />
            <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER} visible={chats((c) => c.length > 0)}>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={2}>
                    <For each={chats}>{(chat) => <ChatRow chat={chat} onDelete={() => removeChat(chat.id)} />}</For>
                </box>
            </scrolledwindow>
        </box>
    )
}
