// Saves the conversation.
import { debounce, privateDir, readText, STATE_DIR, writeText } from "../../../lib/util"

export interface ChatMessage {
    role: "user" | "assistant"
    content: string
    /** the model's reasoning; shown in the chat but never sent back */
    thoughts?: string
    thoughtMs?: number
    /** assistant message that carries an error instead of a reply; never sent back to the API */
    error?: boolean
    provider?: string
    model?: string
}

// ---------------------------------------------------------------- conversation persistence

const CHAT_FILE = `${STATE_DIR}/ai-chat.json`

export function loadConversation(): ChatMessage[] {
    try {
        const data = JSON.parse(readText(CHAT_FILE) ?? "{}")
        const list = Array.isArray(data) ? data : data.messages
        if (!Array.isArray(list)) return []
        return list
            .filter(
                (m: any) =>
                    m &&
                    (m.role === "user" || m.role === "assistant") &&
                    typeof m.content === "string" &&
                    m.content !== "", // replies interrupted by a shell restart
            )
            .map((m: any) => ({
                role: m.role,
                content: m.content,
                thoughts: typeof m.thoughts === "string" ? m.thoughts : undefined,
                thoughtMs: typeof m.thoughtMs === "number" ? m.thoughtMs : undefined,
                error: !!m.error || undefined,
                provider: typeof m.provider === "string" ? m.provider : undefined,
                model: typeof m.model === "string" ? m.model : undefined,
            }))
    } catch (e) {
        console.error("ai: could not restore conversation:", e)
        return []
    }
}

let pendingSave: ChatMessage[] = []
const flushSave = debounce(800, () => {
    privateDir(STATE_DIR)
    writeText(CHAT_FILE, JSON.stringify({ version: 1, messages: pendingSave }))
})

export function saveConversation(messages: ChatMessage[]) {
    pendingSave = messages.map((m) => ({ ...m }))
    flushSave()
}
