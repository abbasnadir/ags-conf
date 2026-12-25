// Saves the chats, one file for each. They are only on this PC.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { CONFIG_DIR, debounce, exists, privateDir, readText, relocate, STATE_DIR, writeText } from "../../../lib/util"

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

export interface SavedChat {
    id: string
    /** the first question */
    title: string
    /** unix seconds */
    updated: number
    count: number
}

const DIR = relocate(`${STATE_DIR}/ai-chats`, `${CONFIG_DIR}/ai-chats`)
/** The only chat that older versions kept */
const OLD_FILE = `${STATE_DIR}/ai-chat.json`

const fileOf = (id: string) => `${DIR}/${id.replace(/[^\w-]/g, "")}.json`
const now = () => Math.floor(Date.now() / 1000)
export const newChatId = () => `${now()}-${GLib.uuid_string_random().slice(0, 4)}`

function parseMessages(data: any): ChatMessage[] {
    const list = Array.isArray(data) ? data : data?.messages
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
}

function read(path: string) {
    try {
        const data = JSON.parse(readText(path) ?? "{}")
        return { messages: parseMessages(data), updated: Number(data?.updated) || 0 }
    } catch (e) {
        console.error(`ai: could not read ${path}:`, e)
        return { messages: [], updated: 0 }
    }
}

export const loadChat = (id: string): ChatMessage[] => (id && exists(fileOf(id)) ? read(fileOf(id)).messages : [])

/** All chats, the newest first. */
export function listChats(): SavedChat[] {
    flush()
    const chats: SavedChat[] = []
    try {
        const files = Gio.File.new_for_path(DIR).enumerate_children("standard::name", Gio.FileQueryInfoFlags.NONE, null)
        for (let info = files.next_file(null); info; info = files.next_file(null)) {
            const id = info.get_name().match(/^([\w-]+)\.json$/)?.[1]
            if (!id) continue
            const { messages, updated } = read(fileOf(id))
            const title = messages.find((m) => m.role === "user")?.content.replace(/\s+/g, " ").trim()
            if (title) chats.push({ id, title, updated, count: messages.length })
        }
    } catch {
        // no chats yet
    }
    return chats.sort((a, b) => b.updated - a.updated)
}

let pending: { id: string; messages: ChatMessage[] } | null = null

function flush() {
    if (!pending) return
    const { id, messages } = pending
    pending = null
    privateDir(DIR)
    writeText(fileOf(id), JSON.stringify({ version: 1, updated: now(), messages }))
}
const queueFlush = debounce(800, flush)

export function saveChat(id: string, messages: ChatMessage[]) {
    if (pending && pending.id !== id) flush()
    pending = { id, messages: messages.map((m) => ({ ...m })) }
    queueFlush()
}

export function deleteChat(id: string) {
    if (pending?.id === id) pending = null
    GLib.unlink(fileOf(id))
}

/** Moves the chat of an older version to the others. Returns its id, or "". */
export function importOldChat(): string {
    if (!exists(OLD_FILE)) return ""
    const { messages } = read(OLD_FILE)
    const id = messages.length ? newChatId() : ""
    if (id) {
        saveChat(id, messages)
        flush()
        if (!exists(fileOf(id))) return ""
    }
    GLib.unlink(OLD_FILE)
    return id
}
