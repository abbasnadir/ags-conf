// The conversation: sending, stopping, starting a new one and going back to an earlier one.
import { Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import { createState } from "gnim"
import {
    ChatMessage,
    deleteChat,
    importOldChat,
    listChats,
    loadChat,
    newChatId,
    SavedChat,
    saveChat,
} from "../../../shared/services/desktop/ai/history"
import { getApiKey } from "../../../shared/services/desktop/ai/keys"
import { ProviderId } from "../../../shared/services/desktop/ai/providers"
import { streamChat } from "../../../shared/services/desktop/ai/stream"
import { settings } from "../../../shared/settings/options"
import { MessageView, messageView } from "./messages"
import { baseUrlFor, modelFor, serverAllowed } from "./model"
import { focusChatInput, setChatView } from "./view"

const [streaming, setStreaming] = createState(false)
export { streaming }
const oldChat = importOldChat()
if (oldChat) settings.ai.chat.set(oldChat)
const messages: ChatMessage[] = loadChat(settings.ai.chat.peek())
const [empty, setEmpty] = createState(messages.length === 0)
export { empty }
/** All saved chats, the newest first */
const [chats, setChats] = createState<SavedChat[]>(listChats())
export { chats }
export const refreshChats = () => setChats(listChats())

let list: Gtk.Box | null = null
let views: MessageView[] = []
let stick = true
let cancellable: Gio.Cancellable | null = null
let stopRequested = false

function persist() {
    if (!messages.length) return
    if (!settings.ai.chat.peek()) settings.ai.chat.set(newChatId())
    saveChat(settings.ai.chat.peek(), messages)
}

/** Shows the conversation in `box`, when the chat opens for the first time. */
export function showMessages(box: Gtk.Box) {
    list = box
    views = []
    fill()
}

function fill() {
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

/** Opens a saved chat, or a new one without an id. The one that was open stays saved. */
export function openChat(id = "") {
    setChatView("chat")
    if (id !== settings.ai.chat.peek() || !id) {
        persist() // also what has arrived of an unfinished answer
        stopGeneration()
        messages.length = 0
        for (const v of views) list?.remove(v.root)
        views = []
        settings.ai.chat.set(id)
        messages.push(...loadChat(id))
        stick = true
        fill()
        refreshChats()
    }
    focusChatInput()
}

export const newChat = () => openChat()

export function removeChat(id: string) {
    if (id === settings.ai.chat.peek()) {
        stopGeneration()
        messages.length = 0
        openChat()
        setChatView("history")
    }
    deleteChat(id)
    refreshChats()
}

export async function send(raw: string) {
    const text = raw.trim()
    if (!text || streaming.peek() || !serverAllowed.peek()) return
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
