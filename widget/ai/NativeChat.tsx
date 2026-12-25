import { Gtk, Gdk } from "ags/gtk4"
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { createState, createComputed } from "gnim"
import { copyToClipboard } from "../../shared/lib/clipboard"
import { openLink } from "../../shared/lib/tools"
import { debounce, firstName } from "../../shared/lib/util"
import { ChatMessage, loadConversation, saveConversation } from "../../shared/services/desktop/ai/history"
import { getApiKey, setApiKey } from "../../shared/services/desktop/ai/keys"
import { DEFAULT_MODELS, ProviderId, providerInfo, PROVIDERS } from "../../shared/services/desktop/ai/providers"
import { streamChat } from "../../shared/services/desktop/ai/stream"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { renderMarkdown, rgbaToHex } from "./markdown"

export const [chatView, setChatView] = createState<"chat" | "settings">("chat")

const [streaming, setStreaming] = createState(false)
const messages: ChatMessage[] = loadConversation()
const [empty, setEmpty] = createState(messages.length === 0)

const RENDER_INTERVAL = 50

let inputView: Gtk.TextView | null = null

/** The text field tells where it is, so other parts can put the cursor in it. */
function setChatInput(view: Gtk.TextView) {
    inputView = view
}

export function focusChatInput() {
    inputView?.grab_focus()
}

const currentModel = createComputed(() => {
    const p = settings.ai.provider()
    return settings.ai.models()[p] || DEFAULT_MODELS[p as ProviderId] || ""
})

function modelFor(provider: ProviderId) {
    return settings.ai.models.peek()[provider]?.trim() || DEFAULT_MODELS[provider]
}

function baseUrlFor(provider: ProviderId) {
    if (provider === "openai") return settings.ai.openaiBaseUrl.peek()
    if (provider === "ollama") return settings.ai.ollamaUrl.peek()
    return ""
}

function openUri(uri: string) {
    openLink(uri)
    return true
}

/** Imperative counterpart of lib/icons `Icon`, for widgets built outside JSX. */
function makeIcon(name: string, size: 16 | 18 = 18) {
    return new Gtk.Label({ label: name, cssClasses: ["icon", `ai-icon-${size}`] })
}

/** Button that copies text and briefly shows a check mark. */
function copyButton(getText: () => string, withLabel: boolean) {
    const icon = makeIcon("content_copy", 16)
    const box = new Gtk.Box({ spacing: 4 })
    box.append(icon)
    if (withLabel) box.append(new Gtk.Label({ label: "Copy" }))
    const btn = new Gtk.Button({
        cssClasses: withLabel ? ["ai-code-copy"] : ["icon-button", "small", "ai-msg-action"],
        tooltipText: "Copy",
        child: box,
        valign: Gtk.Align.CENTER,
    })
    let reset: number | null = null
    btn.connect("clicked", () => {
        copyToClipboard(getText())
        icon.label = "check"
        if (reset !== null) GLib.source_remove(reset)
        reset = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1200, () => {
            icon.label = "content_copy"
            reset = null
            return GLib.SOURCE_REMOVE
        })
    })
    btn.connect("destroy", () => {
        if (reset !== null) GLib.source_remove(reset)
        reset = null
    })
    return btn
}

// ---------------------------------------------------------------- message widgets

type BlockView =
    | { type: "text"; widget: Gtk.Label }
    | { type: "code"; widget: Gtk.Box; lang: Gtk.Label; text: Gtk.Label; code: { value: string } }

function textBlock(markup: string): BlockView {
    const label = new Gtk.Label({
        useMarkup: true,
        wrap: true,
        wrapMode: 2 /* WORD_CHAR */,
        xalign: 0,
        selectable: true,
        hexpand: true,
        halign: Gtk.Align.FILL,
        cssClasses: ["ai-md"],
    })
    label.set_markup(markup)
    label.connect("activate-link", (_l, uri: string) => openUri(uri))
    return { type: "text", widget: label }
}

function codeBlock(lang: string, code: string): BlockView {
    const ref = { value: code }
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, cssClasses: ["ai-code"] })
    const header = new Gtk.Box({ cssClasses: ["ai-code-header"], spacing: 6 })
    const langLabel = new Gtk.Label({
        label: lang || "code",
        cssClasses: ["ai-code-lang"],
        hexpand: true,
        xalign: 0,
    })
    header.append(langLabel)
    header.append(copyButton(() => ref.value, true))
    const text = new Gtk.Label({
        label: code,
        xalign: 0,
        yalign: 0,
        selectable: true,
        cssClasses: ["ai-code-text"],
    })
    const scroll = new Gtk.ScrolledWindow({
        hscrollbarPolicy: Gtk.PolicyType.AUTOMATIC,
        vscrollbarPolicy: Gtk.PolicyType.NEVER,
        propagateNaturalHeight: true,
        cssClasses: ["ai-code-scroll"],
        child: text,
    })
    box.append(header)
    box.append(scroll)
    return { type: "code", widget: box, lang: langLabel, text, code: ref }
}

/** Renders Markdown into a box, only touching the blocks that changed since the last call. */
function markdownBlocks(box: Gtk.Box) {
    let blocks: BlockView[] = []
    return (source: string) => {
        const c = box.get_color()
        const next = renderMarkdown(source, { codeBg: rgbaToHex(c.red, c.green, c.blue) })
        let i = 0
        for (; i < next.length; i++) {
            const b = next[i]
            const cur = blocks[i]
            if (cur && cur.type === b.type) {
                if (cur.type === "text" && b.type === "text") {
                    if (cur.widget.label !== b.markup) cur.widget.set_markup(b.markup)
                } else if (cur.type === "code" && b.type === "code") {
                    if (cur.code.value !== b.code) {
                        cur.code.value = b.code
                        cur.text.label = b.code
                    }
                    const lang = b.lang || "code"
                    if (cur.lang.label !== lang) cur.lang.label = lang
                }
                continue
            }
            for (const stale of blocks.splice(i)) box.remove(stale.widget)
            for (; i < next.length; i++) {
                const nb = next[i]
                const view = nb.type === "text" ? textBlock(nb.markup) : codeBlock(nb.lang, nb.code)
                blocks.push(view)
                box.append(view.widget)
            }
            break
        }
        for (const stale of blocks.splice(next.length)) box.remove(stale.widget)
    }
}

/** Collapsible reasoning. Opens while the model is thinking and folds away once it answers. */
function thoughtsView(msg: ChatMessage) {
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
    const revealer = new Gtk.Revealer({ child: scroll, transitionDuration: 180 })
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

interface MessageView {
    msg: ChatMessage
    root: Gtk.Widget
    /** throttled re-render, for streaming */
    schedule(): void
    /** immediate re-render */
    render(): void
    setPending(pending: boolean): void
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
    return { msg, root, render, schedule: render, setPending: () => {} }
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

    const render = () => {
        if (timer !== null) {
            GLib.source_remove(timer)
            timer = null
        }
        root.set_css_classes(["ai-msg", "ai-msg-assistant", ...(msg.error ? ["error"] : [])])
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
            errorLabel.label = msg.content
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
        if (pending) root.add_css_class("streaming")
        else root.remove_css_class("streaming")
    }

    render()
    return { msg, root, render, schedule, setPending }
}

function messageView(msg: ChatMessage) {
    return msg.role === "user" ? userView(msg) : assistantView(msg)
}

// ---------------------------------------------------------------- chat page

const SUGGESTIONS = [
    { icon: "terminal", text: "Explain what journalctl -b -p err shows" },
    { icon: "code", text: "Write a bash script that renames photos by their EXIF date" },
    { icon: "lightbulb", text: "Give me 3 ideas to make my Hyprland setup feel snappier" },
]

let list: Gtk.Box | null = null
let views: MessageView[] = []
let stick = true
let cancellable: Gio.Cancellable | null = null
let stopRequested = false

function persist() {
    saveConversation(messages)
}

/** Shows the conversation in `box`, when the chat opens for the first time. */
function showMessages(box: Gtk.Box) {
    list = box
    views = []
    for (const m of messages) appendView(m)
    setEmpty(messages.length === 0)
}

/** Keeps the newest message in view, unless the user scrolled up. */
function followNewest(adj: Gtk.Adjustment) {
    adj.connect("changed", () => {
        if (stick) adj.value = adj.upper - adj.page_size
    })
    adj.connect("value-changed", () => {
        stick = adj.value >= adj.upper - adj.page_size - 32
    })
}

function appendView(msg: ChatMessage) {
    const view = messageView(msg)
    views.push(view)
    list?.append(view.root)
    setEmpty(false)
    return view
}

settings.ai.showThoughts.get.subscribe(() => views.forEach((v) => v.render()))

function stopGeneration() {
    stopRequested = true
    cancellable?.cancel()
}

function newChat() {
    stopGeneration()
    messages.length = 0
    for (const v of views) list?.remove(v.root)
    views = []
    setEmpty(true)
    persist()
    focusChatInput()
}

async function send(raw: string) {
    const text = raw.trim()
    if (!text || streaming.peek()) return
    setChatView("chat")

    const provider = (settings.ai.provider.peek() as ProviderId) ?? "gemini"
    const model = modelFor(provider)
    const user: ChatMessage = { role: "user", content: text }
    messages.push(user)
    appendView(user)

    const reply: ChatMessage = { role: "assistant", content: "", provider, model }
    const history = [...messages]
    messages.push(reply)
    const view = appendView(reply)
    stick = true
    stopRequested = false
    setStreaming(true)
    view.setPending(true)
    persist()

    const apiKey = await getApiKey(provider)
    let thoughtStart = 0
    const stopClock = () => {
        if (thoughtStart) reply.thoughtMs = Date.now() - thoughtStart
        thoughtStart = 0
    }

    const done = (result: { cancelled: boolean; error?: string }) => {
        cancellable = null
        setStreaming(false)
        stopClock()
        view.setPending(false)
        if (result.error) {
            if (reply.content.trim() === "") {
                reply.error = true
                reply.content = result.error
            } else {
                const err: ChatMessage = { role: "assistant", content: result.error, error: true, provider, model }
                if (messages.includes(reply)) {
                    messages.push(err)
                    appendView(err)
                }
            }
        } else if (result.cancelled && reply.content.trim() === "") {
            reply.error = true
            reply.content = "Stopped."
        } else if (reply.content.trim() === "") {
            reply.error = true
            reply.content = "The model returned an empty reply."
        }
        view.render()
        if (messages.includes(reply)) persist()
    }

    if (stopRequested) return done({ cancelled: true })

    cancellable = streamChat(
        {
            provider,
            model,
            messages: history,
            systemPrompt: settings.ai.systemPrompt.peek(),
            apiKey,
            baseUrl: baseUrlFor(provider),
            thoughts: settings.ai.showThoughts.peek(),
        },
        {
            onThought(delta) {
                thoughtStart ||= Date.now()
                reply.thoughts = (reply.thoughts ?? "") + delta
                view.setPending(true)
                view.schedule()
            },
            onDelta(delta) {
                stopClock()
                reply.content += delta
                view.setPending(true)
                view.schedule()
            },
            onDone: done,
        },
    )
}

function ProviderMenu() {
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

function EmptyState() {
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
        </box>
    )
}

function Composer() {
    const [hasText, setHasText] = createState(false)
    let buffer: Gtk.TextBuffer

    const submit = () => {
        if (streaming.peek()) return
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
                    sensitive={createComputed(() => streaming() || hasText())}
                    onClicked={() => (streaming.peek() ? stopGeneration() : submit())}
                >
                    <Icon name={streaming((s) => (s ? "stop" : "send"))} size={20} />
                </button>
            </box>
            <box class="ai-composer-bar" spacing={6}>
                <ProviderMenu />
                <box hexpand />
                <button class="icon-button small" tooltipText="New chat" onClicked={newChat}>
                    <Icon name="add_comment" size={18} />
                </button>
            </box>
        </box>
    )
}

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
            <Composer />
        </box>
    )
}

// ---------------------------------------------------------------- settings page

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

function setModel(provider: ProviderId, model: string) {
    const cur = settings.ai.models.peek()
    if (cur[provider] === model) return
    settings.ai.models.set({ ...cur, [provider]: model })
}

const [keyStatus, setKeyStatus] = createState("")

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
                    <entry
                        class="ai-entry"
                        placeholderText="https://api.openai.com/v1"
                        $={(self) =>
                            bindEntry(self, () => settings.ai.openaiBaseUrl.peek(), (t) =>
                                settings.ai.openaiBaseUrl.set(t),
                            )
                        }
                    />
                </Field>
            )}
            {id === "ollama" && (
                <Field label="Server URL">
                    <entry
                        class="ai-entry"
                        placeholderText="http://localhost:11434"
                        $={(self) =>
                            bindEntry(self, () => settings.ai.ollamaUrl.peek(), (t) => settings.ai.ollamaUrl.set(t))
                        }
                    />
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

function SettingsPage() {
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
                    label="API keys are stored in the GNOME keyring, never in plain-text config."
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
                            label="For models that share their reasoning"
                            halign={Gtk.Align.START}
                        />
                    </box>
                    <switch
                        valign={Gtk.Align.CENTER}
                        active={settings.ai.showThoughts.get}
                        onNotifyActive={(self) => settings.ai.showThoughts.set(self.active)}
                    />
                </box>
                <label class="ai-settings-status" label={keyStatus} visible={keyStatus((s) => s !== "")} wrap xalign={0} />
            </box>
        </scrolledwindow>
    )
}

export default function NativeChat() {
    return (
        <stack
            class="ai-native"
            vexpand
            hexpand
            transitionType={Gtk.StackTransitionType.SLIDE_LEFT_RIGHT}
            transitionDuration={180}
            visibleChildName={chatView}
        >
            <box $type="named" name="chat" vexpand>
                <ChatPage />
            </box>
            <box $type="named" name="settings" vexpand>
                <SettingsPage />
            </box>
        </stack>
    )
}
