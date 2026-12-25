// Menu to pick service and model.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { ProviderId, providerInfo, PROVIDERS } from "../../../shared/services/desktop/ai/providers"
import { settings } from "../../../shared/settings/options"
import { Icon } from "../../../shared/ui/Icon"
import { currentModel, modelFor } from "./model"
import { setChatView } from "./view"

export function ProviderMenu() {
    let menu: Gtk.MenuButton
    let modelEntry: Gtk.Entry
    const icon = settings.ai.provider.get((p) => providerInfo(p).icon)
    const name = createComputed(() => `${providerInfo(settings.ai.provider()).name} · ${currentModel()}`)

    return (
        <menubutton
            class="ai-provider-button"
            tooltipText="Provider and model"
            $={(self) => (menu = self)}
        >
            <box spacing={6}>
                <Icon name={icon} size={16} />
                <label label={name} ellipsize={3} maxWidthChars={28} />
                <Icon name="expand_more" size={16} />
            </box>
            <popover
                class="ai-provider-popover"
                onNotifyVisible={(self) => {
                    if (self.visible) modelEntry.text = modelFor(settings.ai.provider.peek() as ProviderId)
                }}
            >
                <box orientation={Gtk.Orientation.VERTICAL} spacing={4} widthRequest={260}>
                    <label class="section-label" label="Provider" halign={Gtk.Align.START} />
                    {PROVIDERS.map((p) => (
                        <button
                            class={settings.ai.provider.get((cur) => `ai-provider-option ${cur === p.id ? "active" : ""}`)}
                            onClicked={() => {
                                settings.ai.provider.set(p.id)
                                modelEntry.text = modelFor(p.id)
                            }}
                        >
                            <box spacing={10}>
                                <Icon name={p.icon} size={18} />
                                <label label={p.name} hexpand halign={Gtk.Align.START} />
                                <box visible={settings.ai.provider.get((cur) => cur === p.id)}>
                                    <Icon name="check" size={16} />
                                </box>
                            </box>
                        </button>
                    ))}
                    <label class="section-label" label="Model" halign={Gtk.Align.START} />
                    <entry
                        class="ai-entry"
                        placeholderText="Model name"
                        $={(self) => (modelEntry = self)}
                        onActivate={(self) => {
                            const p = settings.ai.provider.peek()
                            settings.ai.models.set({ ...settings.ai.models.peek(), [p]: self.text.trim() })
                            menu.popdown()
                        }}
                    />
                    <button
                        class="ai-provider-option"
                        onClicked={() => {
                            menu.popdown()
                            setChatView("settings")
                        }}
                    >
                        <box spacing={10}>
                            <Icon name="key" size={18} />
                            <label label="API keys & settings…" halign={Gtk.Align.START} />
                        </box>
                    </button>
                </box>
            </popover>
        </menubutton>
    )
}
