// Chat tab: talks to the AI services with an API key, or to Ollama.
import { Gtk } from "ags/gtk4"
import { animated } from "../../../shared/settings/animations"
import { Composer } from "./Composer"
import { EmptyState } from "./EmptyState"
import { HistoryPage } from "./HistoryPage"
import { NewServer } from "./NewServer"
import { SettingsPage } from "./SettingsPage"
import { empty, followNewest, showMessages } from "./conversation"
import { chatView } from "./view"

function ChatPage() {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} vexpand>
            <overlay vexpand>
                <scrolledwindow
                    class="ai-messages-scroll"
                    vexpand
                    hscrollbarPolicy={Gtk.PolicyType.NEVER}
                    $={(self) => followNewest(self.vadjustment)}
                >
                    {/* The default policy squeezes open thoughts to their minimum height. */}
                    <Gtk.Viewport vscrollPolicy={Gtk.ScrollablePolicy.NATURAL}>
                        <box
                            class="ai-messages"
                            orientation={Gtk.Orientation.VERTICAL}
                            spacing={14}
                            valign={Gtk.Align.START}
                            $={showMessages}
                        />
                    </Gtk.Viewport>
                </scrolledwindow>
                <box $type="overlay" halign={Gtk.Align.FILL} valign={Gtk.Align.CENTER} canTarget={empty}>
                    <box hexpand />
                    <EmptyState />
                    <box hexpand />
                </box>
            </overlay>
            <NewServer />
            <Composer />
        </box>
    )
}

export default function NativeChat() {
    return (
        <stack
            class="ai-native"
            vexpand
            hexpand
            transitionType={Gtk.StackTransitionType.SLIDE_LEFT_RIGHT}
            transitionDuration={animated(180)}
            visibleChildName={chatView}
        >
            <box $type="named" name="chat" vexpand>
                <ChatPage />
            </box>
            <box $type="named" name="history" vexpand>
                <HistoryPage />
            </box>
            <box $type="named" name="settings" vexpand>
                <SettingsPage />
            </box>
        </stack>
    )
}
