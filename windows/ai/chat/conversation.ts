// The conversation: sending, stopping and starting over.
import { Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import { createState } from "gnim"
import { ChatMessage, loadConversation, saveConversation } from "../../../shared/services/desktop/ai/history"
import { getApiKey } from "../../../shared/services/desktop/ai/keys"
import { ProviderId } from "../../../shared/services/desktop/ai/providers"
import { streamChat } from "../../../shared/services/desktop/ai/stream"
import { settings } from "../../../shared/settings/options"
import { MessageView, messageView } from "./messages"
import { baseUrlFor, modelFor } from "./model"
import { focusChatInput, setChatView } from "./view"

const [streaming, setStreaming] = createState(false)
export { streaming }
const messages: ChatMessage[] = loadConversation()
const [empty, setEmpty] = createState(messages.length === 0)
export { empty }

let list: Gtk.Box | null = null
let views: MessageView[] = []
let stick = true
let cancellable: Gio.Cancellable | null = null
let stopRequested = false

function persist() {
    saveConversation(messages)
}

/** Shows the conversation in `box`, when the chat opens for the first time. */
export function showMessages(box: Gtk.Box) {
    list = box
    views = []
    for (const m of messages) appendView(m)
    setEmpty(messages.length === 0)
}

/** Keeps the newest message in view, unless the user scrolled up. */
export function followNewest(adj: Gtk.Adjustment) {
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

export function stopGeneration() {
    stopRequested = true
    cancellable?.cancel()
}

export function newChat() {
    stopGeneration()
    messages.length = 0
    for (const v of views) list?.remove(v.root)
    views = []
    setEmpty(true)
    persist()
    focusChatInput()
}

export async function send(raw: string) {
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
