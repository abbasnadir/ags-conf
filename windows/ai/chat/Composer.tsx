// Text field and send button.
import { Gtk, Gdk } from "ags/gtk4"
import { createState, createComputed } from "gnim"
import { providerInfo } from "../../../shared/services/desktop/ai/providers"
import { settings } from "../../../shared/settings/options"
import { Icon } from "../../../shared/ui/Icon"
import { ProviderMenu } from "./ProviderMenu"
import { empty, newChat, send, stopGeneration, streaming } from "./conversation"
import { serverAllowed } from "./model"
import { setChatInput } from "./view"

export function Composer() {
    const [hasText, setHasText] = createState(false)
    let buffer: Gtk.TextBuffer

    const submit = () => {
        if (streaming.peek() || !serverAllowed.peek()) return
        const text = buffer.text
        if (!text.trim()) return
        buffer.set_text("", -1)
        send(text)
    }

    return (
        <box class="ai-composer" orientation={Gtk.Orientation.VERTICAL} spacing={6}>
            <box class="ai-input-box" spacing={6}>
                <overlay hexpand>
                    <scrolledwindow
                        class="ai-input-scroll"
                        hscrollbarPolicy={Gtk.PolicyType.NEVER}
                        vscrollbarPolicy={Gtk.PolicyType.AUTOMATIC}
                        propagateNaturalHeight
                        maxContentHeight={160}
                    >
                        <Gtk.TextView
                            class="ai-input"
                            wrapMode={Gtk.WrapMode.WORD_CHAR}
                            acceptsTab={false}
                            hexpand
                            $={(self) => {
                                setChatInput(self)
                                buffer = self.buffer
                                buffer.connect("changed", () => setHasText(buffer.text.length > 0))
                                const keys = new Gtk.EventControllerKey()
                                keys.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
                                keys.connect("key-pressed", (_c, keyval, _code, state) => {
                                    if (keyval !== Gdk.KEY_Return && keyval !== Gdk.KEY_KP_Enter) return false
                                    if (state & Gdk.ModifierType.SHIFT_MASK) return false
                                    submit()
                                    return true
                                })
                                self.add_controller(keys)
                            }}
                        />
                    </scrolledwindow>
                    <label
                        $type="overlay"
                        class="ai-placeholder"
                        label={settings.ai.provider.get((p) => `Message ${providerInfo(p).name}…`)}
                        halign={Gtk.Align.START}
                        valign={Gtk.Align.START}
                        canTarget={false}
                        visible={hasText((t) => !t)}
                    />
                </overlay>
                <button
                    class={streaming((s) => `ai-send ${s ? "stop" : ""}`)}
                    valign={Gtk.Align.END}
                    tooltipText={streaming((s) => (s ? "Stop" : "Send (Enter)"))}
                    sensitive={createComputed(() => streaming() || (hasText() && serverAllowed()))}
                    onClicked={() => (streaming.peek() ? stopGeneration() : submit())}
                >
                    <Icon name={streaming((s) => (s ? "stop" : "send"))} size={20} />
                </button>
            </box>
            <box class="ai-composer-bar" spacing={6}>
                <ProviderMenu />
                <box hexpand />
                <button
                    class="icon-button small"
                    tooltipText="New chat. This one stays in your chats."
                    sensitive={empty((e) => !e)}
                    onClicked={newChat}
                >
                    <Icon name="add_comment" size={18} />
                </button>
            </box>
        </box>
    )
}
