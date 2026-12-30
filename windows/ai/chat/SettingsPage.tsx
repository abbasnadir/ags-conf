// API keys, models and system prompt.
import { Gtk } from "ags/gtk4"
import { createState } from "gnim"
import { clamp, debounce } from "../../../shared/lib/util"
import { getApiKey, setApiKey } from "../../../shared/services/desktop/ai/keys"
import { DEFAULT_MODELS, DEFAULT_URLS, ProviderId, providerInfo, PROVIDERS } from "../../../shared/services/desktop/ai/providers"
import { openPopup } from "../../../shared/services/popups"
import { settings } from "../../../shared/settings/options"
import { Icon } from "../../../shared/ui/Icon"
import { baseUrlFor, setBaseUrl, setModel } from "./model"
import { chatView, setChatView } from "./view"

function Field({ label, children }: { label: string; children: JSX.Element }) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
            <label class="ai-field-label" label={label} halign={Gtk.Align.START} />
            {children}
        </box>
    )
}

function bindEntry(entry: Gtk.Editable, initial: () => string, commit: (text: string) => void) {
    entry.text = initial()
    entry.connect("notify::text", () => commit(entry.text.trim()))
    chatView.subscribe(() => {
        if (chatView.peek() === "settings") entry.text = initial()
    })
}

const [keyStatus, setKeyStatus] = createState("")

/** Saves once it is complete: with Enter, when leaving the field, and when leaving the page. */
function AddressEntry({ provider }: { provider: keyof typeof DEFAULT_URLS }) {
    return (
        <entry
            class="ai-entry"
            placeholderText={DEFAULT_URLS[provider]}
            $={(self) => {
                const show = () => (self.text = baseUrlFor(provider))
                const commit = () => {
                    if (self.text.trim() === baseUrlFor(provider)) return
                    const ok = setBaseUrl(provider, self.text.trim())
                    setKeyStatus(ok ? "" : "You can't use that address. It has to start with https:// or http://")
                    show()
                }
                show()
                self.connect("activate", commit)
                const focus = new Gtk.EventControllerFocus()
                focus.connect("leave", commit)
                self.add_controller(focus)
                chatView.subscribe(() => (chatView.peek() === "settings" ? show() : commit()))
            }}
        />
    )
}

function KeyEntry({ provider, optional }: { provider: ProviderId; optional?: boolean }) {
    let loading = false
    let lastStored = ""
    const store = debounce(700, (key: string) => {
        if (key === lastStored) return
        setApiKey(provider, key).then((ok) => {
            if (ok) lastStored = key
            setKeyStatus(
                ok
                    ? `${providerInfo(provider).name} key ${key ? "saved to" : "removed from"} the keyring`
                    : `Could not access the keyring for ${providerInfo(provider).name}`,
            )
        })
    })
    const load = (self: Gtk.PasswordEntry) => {
        getApiKey(provider).then((key) => {
            loading = true
            lastStored = key
            self.text = key
            loading = false
        })
    }
    return (
        <Gtk.PasswordEntry
            class="ai-entry"
            showPeekIcon
            placeholderText={optional ? "API key (optional)" : "API key"}
            $={(self) => {
                self.connect("notify::text", () => {
                    if (!loading) store(self.text.trim())
                })
                chatView.subscribe(() => {
                    if (chatView.peek() === "settings") load(self)
                })
            }}
        />
    )
}

function ProviderCard({ id }: { id: ProviderId }) {
    const info = providerInfo(id)
    return (
        <box class="ai-settings-card" orientation={Gtk.Orientation.VERTICAL} spacing={10}>
            <box spacing={8}>
                <Icon name={info.icon} size={20} />
                <label class="ai-settings-title" label={info.name} hexpand halign={Gtk.Align.START} />
                <button
                    class={settings.ai.provider.get((p) => `pill-button ${p === id ? "primary" : ""}`)}
                    onClicked={() => settings.ai.provider.set(id)}
                >
                    <label label={settings.ai.provider.get((p) => (p === id ? "In use" : "Use"))} />
                </button>
            </box>
            {id === "openai" && (
                <Field label="Base URL">
                    <AddressEntry provider="openai" />
                </Field>
            )}
            {id === "ollama" && (
                <Field label="Server URL">
                    <AddressEntry provider="ollama" />
                </Field>
            )}
            <Field label="Model">
                <entry
                    class="ai-entry"
                    placeholderText={DEFAULT_MODELS[id]}
                    $={(self) => bindEntry(self, () => settings.ai.models.peek()[id] ?? "", (t) => setModel(id, t))}
                />
            </Field>
            <Field label={id === "ollama" ? "API key (optional, for proxies)" : "API key"}>
                <KeyEntry provider={id} optional={id !== "gemini"} />
            </Field>
        </box>
    )
}

/** The options that matter while reading. The others are in Customize > Windows. */
function LookCard() {
    const { opacity, blur } = settings.ai.look
    return (
        <box class="ai-settings-card" orientation={Gtk.Orientation.VERTICAL} spacing={10}>
            <box spacing={8}>
                <Icon name="blur_on" size={20} />
                <label class="ai-settings-title" label="Background" halign={Gtk.Align.START} hexpand />
                <button class="pill-button" onClicked={() => openPopup("settings", "windows/ai")}>
                    <label label="More" />
                </button>
            </box>
            <box spacing={12}>
                <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                    <label class="ai-look-label" label="Blur what's behind the chat" halign={Gtk.Align.START} />
                    <label class="ai-settings-hint" label="You only see the blur when the opacity is below 100%." halign={Gtk.Align.START} />
                </box>
                <switch
                    valign={Gtk.Align.CENTER}
                    active={blur.get}
                    onNotifyActive={(self) => self.active !== blur.peek() && blur.set(self.active)}
                />
            </box>
            <box spacing={12}>
                <label class="ai-look-label" label="Opacity" hexpand halign={Gtk.Align.START} />
                <slider
                    widthRequest={160}
                    min={0.4}
                    max={1}
                    value={opacity.get}
                    onChangeValue={(_s, _scroll, v) => {
                        const value = Math.round(clamp(v, 0.4, 1) * 100) / 100
                        if (value !== opacity.peek()) opacity.set(value)
                        return true
                    }}
                />
                <label widthChars={4} xalign={1} label={opacity.get((v) => `${Math.round(v * 100)}%`)} />
            </box>
        </box>
    )
}

export function SettingsPage() {
    return (
        <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER} class="ai-settings-scroll">
            <box class="ai-settings" orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                <box spacing={8}>
                    <button class="icon-button" tooltipText="Back to chat" onClicked={() => setChatView("chat")}>
                        <Icon name="arrow_back" size={20} />
                    </button>
                    <label class="ai-settings-heading" label="Chat settings" halign={Gtk.Align.START} hexpand />
                </box>
                <label
                    class="ai-settings-hint"
                    label="Your API keys are stored in the GNOME keyring."
                    wrap
                    xalign={0}
                />
                {PROVIDERS.map((p) => (
                    <ProviderCard id={p.id} />
                ))}
                <box class="ai-settings-card" orientation={Gtk.Orientation.VERTICAL} spacing={8}>
                    <box spacing={8}>
                        <Icon name="tune" size={20} />
                        <label class="ai-settings-title" label="System prompt" halign={Gtk.Align.START} />
                    </box>
                    <Gtk.TextView
                        class="ai-prompt-input"
                        wrapMode={Gtk.WrapMode.WORD_CHAR}
                        $={(self) => {
                            const buf = self.buffer
                            buf.set_text(settings.ai.systemPrompt.peek(), -1)
                            buf.connect("changed", () => {
                                if (buf.text !== settings.ai.systemPrompt.peek()) settings.ai.systemPrompt.set(buf.text)
                            })
                        }}
                    />
                </box>
                <box class="ai-settings-card" spacing={12}>
                    <Icon name="neurology" size={20} />
                    <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                        <label class="ai-settings-title" label="Show thoughts" halign={Gtk.Align.START} />
                        <label
                            class="ai-settings-hint"
                            label="You can only see them if your model shares them."
                            halign={Gtk.Align.START}
                        />
                    </box>
                    <switch
                        valign={Gtk.Align.CENTER}
                        active={settings.ai.showThoughts.get}
                        onNotifyActive={(self) => settings.ai.showThoughts.set(self.active)}
                    />
                </box>
                <LookCard />
                <label class="ai-settings-status" label={keyStatus} visible={keyStatus((s) => s !== "")} wrap xalign={0} />
            </box>
        </scrolledwindow>
    )
}
