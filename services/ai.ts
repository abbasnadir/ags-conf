import GLib from "gi://GLib"
import Gio from "gi://Gio"
import Soup from "gi://Soup?version=3.0"
import Secret from "gi://Secret"
import { STATE_DIR, debounce, privateDir, readText, writeText } from "../lib/util"

export type ProviderId = "gemini" | "openai" | "ollama"

export interface ProviderInfo {
    id: ProviderId
    name: string
    icon: string
    /** whether requests fail without a key */
    needsKey: boolean
}

export const PROVIDERS: ProviderInfo[] = [
    { id: "gemini", name: "Gemini", icon: "auto_awesome", needsKey: true },
    { id: "openai", name: "OpenAI-compatible", icon: "smart_toy", needsKey: false },
    { id: "ollama", name: "Ollama", icon: "memory", needsKey: false },
]

export const DEFAULT_MODELS: Record<ProviderId, string> = {
    gemini: "gemini-2.5-flash",
    openai: "gpt-4o-mini",
    ollama: "llama3.2",
}

export function providerInfo(id: string): ProviderInfo {
    return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]
}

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

// ---------------------------------------------------------------- keyring

const schema = Secret.Schema.new("io.ags-shell.ai", Secret.SchemaFlags.NONE, {
    provider: Secret.SchemaAttributeType.STRING,
})

const keyCache = new Map<string, string>()

export function getApiKey(provider: string): Promise<string> {
    const hit = keyCache.get(provider)
    if (hit !== undefined) return Promise.resolve(hit)
    return new Promise((resolve) => {
        Secret.password_lookup(schema, { provider }, null, (_src, res) => {
            try {
                const key = Secret.password_lookup_finish(res) ?? ""
                keyCache.set(provider, key)
                resolve(key)
            } catch (e) {
                console.error(`ai: keyring lookup for ${provider} failed:`, e)
                resolve("")
            }
        })
    })
}

/** Stores the key in the GNOME keyring; an empty key removes it. */
export function setApiKey(provider: string, key: string): Promise<boolean> {
    key = key.trim()
    return new Promise((resolve) => {
        const done = (ok: boolean) => {
            if (ok) keyCache.set(provider, key)
            resolve(ok)
        }
        if (!key) {
            Secret.password_clear(schema, { provider }, null, (_src, res) => {
                try {
                    Secret.password_clear_finish(res)
                    done(true)
                } catch (e) {
                    console.error(`ai: keyring clear for ${provider} failed:`, e)
                    done(false)
                }
            })
            return
        }
        Secret.password_store(
            schema,
            { provider },
            Secret.COLLECTION_DEFAULT,
            `AGS shell AI key (${providerInfo(provider).name})`,
            key,
            null,
            (_src, res) => {
                try {
                    done(Secret.password_store_finish(res))
                } catch (e) {
                    console.error(`ai: keyring store for ${provider} failed:`, e)
                    done(false)
                }
            },
        )
    })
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

// ---------------------------------------------------------------- clipboard

export function copyToClipboard(text: string) {
    try {
        const proc = Gio.Subprocess.new(["wl-copy"], Gio.SubprocessFlags.STDIN_PIPE)
        proc.communicate_utf8_async(text, null, (p, res) => {
            try {
                p!.communicate_utf8_finish(res)
            } catch (e) {
                console.error("ai: wl-copy failed:", e)
            }
        })
    } catch (e) {
        console.error("ai: wl-copy failed:", e)
    }
}

// ---------------------------------------------------------------- stream parsing (pure, testable)

export type ParseResult = { text?: string; thought?: string; done?: boolean; error?: string }

function errorText(obj: any): string | undefined {
    const err = obj?.error
    if (!err) return undefined
    if (typeof err === "string") return err
    if (Array.isArray(err)) return errorText({ error: err[0] }) ?? JSON.stringify(err)
    return err.message ?? err.status ?? JSON.stringify(err)
}

/** One SSE `data:` payload from Gemini's streamGenerateContent?alt=sse. */
export function parseGemini(payload: string): ParseResult {
    const obj = JSON.parse(payload)
    const error = errorText(obj)
    if (error) return { error }
    const cand = obj.candidates?.[0]
    const parts = (cand?.content?.parts ?? []).filter((p: any) => typeof p.text === "string")
    const join = (thought: boolean) =>
        parts
            .filter((p: any) => !!p.thought === thought)
            .map((p: any) => p.text)
            .join("")
    const text = join(false)
    const thought = join(true)
    const block = obj.promptFeedback?.blockReason
    if (block) return { error: `Request blocked by Gemini (${block}).` }
    const finish = cand?.finishReason
    if (finish && finish !== "STOP" && finish !== "MAX_TOKENS" && !text)
        return { error: `Gemini stopped generating (${finish}).` }
    return { text, thought }
}

/** One SSE `data:` payload from an OpenAI-compatible /chat/completions stream. */
export function parseOpenAI(payload: string): ParseResult {
    if (payload === "[DONE]") return { done: true }
    const obj = JSON.parse(payload)
    const error = errorText(obj)
    if (error) return { error }
    const delta = obj.choices?.[0]?.delta
    const text = delta?.content
    // DeepSeek, vLLM and LM Studio use reasoning_content; OpenRouter and Groq use reasoning
    const thought = delta?.reasoning_content ?? delta?.reasoning
    return { text: typeof text === "string" ? text : "", thought: typeof thought === "string" ? thought : "" }
}

/** One NDJSON line from Ollama's /api/chat. */
export function parseOllama(line: string): ParseResult {
    const obj = JSON.parse(line)
    const error = errorText(obj)
    if (error) return { error }
    const text = obj.message?.content
    const thought = obj.message?.thinking
    return {
        text: typeof text === "string" ? text : "",
        thought: typeof thought === "string" ? thought : "",
        done: obj.done === true,
    }
}

/**
 * Separates a leading <think>…</think> block from the reply, for servers that leave the
 * reasoning inside the text. Tags may be split across chunks.
 */
export class ThinkSplitter {
    #state: "start" | "thinking" | "reply" = "start"
    #buf = ""

    push(chunk: string): { text: string; thought: string } {
        if (this.#state === "reply") return { text: chunk, thought: "" }
        this.#buf += chunk
        if (this.#state === "start") {
            const lead = this.#buf.trimStart()
            if (lead.startsWith("<think>")) {
                this.#state = "thinking"
                this.#buf = lead.slice(7)
            } else if ("<think>".startsWith(lead)) {
                return { text: "", thought: "" }
            } else {
                this.#state = "reply"
                return { text: this.#take(), thought: "" }
            }
        }
        const end = this.#buf.indexOf("</think>")
        if (end >= 0) {
            const all = this.#take()
            this.#state = "reply"
            return { thought: all.slice(0, end), text: all.slice(end + 8).trimStart() }
        }
        // hold back what may be the start of the closing tag
        let keep = Math.min(7, this.#buf.length)
        while (keep > 0 && !"</think>".startsWith(this.#buf.slice(-keep))) keep--
        const all = this.#take()
        this.#buf = all.slice(all.length - keep)
        return { thought: all.slice(0, all.length - keep), text: "" }
    }

    flush() {
        const rest = this.#take()
        return this.#state === "thinking" ? { thought: rest, text: "" } : { thought: "", text: rest }
    }

    #take() {
        const all = this.#buf
        this.#buf = ""
        return all
    }
}

/** Extracts a readable message from an HTTP error body. */
export function httpErrorMessage(status: number, reason: string, body: string): string {
    let detail = body.trim()
    try {
        const parsed = JSON.parse(detail)
        detail = errorText(Array.isArray(parsed) ? parsed[0] : parsed) ?? detail
    } catch {
        // plain-text body
    }
    if (detail.length > 600) detail = detail.slice(0, 600) + "…"
    return `HTTP ${status}${reason ? ` ${reason}` : ""}${detail ? `: ${detail}` : ""}`
}

/**
 * Line-oriented SSE decoder: collects `data:` lines and emits the joined payload
 * at each blank line (event boundary) or on flush().
 */
export class SseDecoder {
    #data: string[] = []
    constructor(private emit: (payload: string) => void) {}

    push(line: string) {
        if (line === "") return this.flush()
        if (line.startsWith(":")) return
        if (line.startsWith("data:")) {
            this.#data.push(line.slice(5).replace(/^ /, ""))
        }
        // `event:`, `id:`, `retry:` are irrelevant here
    }

    flush() {
        if (this.#data.length === 0) return
        const payload = this.#data.join("\n")
        this.#data = []
        this.emit(payload)
    }
}

// ---------------------------------------------------------------- requests

export interface StreamOptions {
    provider: ProviderId
    model: string
    messages: ChatMessage[]
    systemPrompt: string
    apiKey: string
    /** OpenAI base URL or Ollama URL */
    baseUrl: string
    /** ask the model for its reasoning, where that has to be requested */
    thoughts: boolean
}

export interface StreamHandlers {
    onDelta(text: string): void
    onThought(text: string): void
    /** called exactly once, also after cancellation or errors */
    onDone(result: { cancelled: boolean; error?: string }): void
}

interface Request {
    url: string
    headers: Record<string, string>
    body: unknown
    kind: "sse" | "ndjson"
    parse: (payload: string) => ParseResult
}

const trimSlash = (url: string) => url.trim().replace(/\/+$/, "")

function history(messages: ChatMessage[]) {
    return messages.filter((m) => !m.error && m.content.trim() !== "")
}

const LOCAL = /^http:\/\/(localhost|127\.[\d.]+|10\.[\d.]+|192\.168\.[\d.]+|172\.(1[6-9]|2\d|3[01])\.[\d.]+|\[::1\]|[\w-]+(\.(local|lan|home\.arpa))?)(:\d+)?(\/|$)/i

/** Refuses to send the key where others could read it on the way. */
function keyHeader(url: string, key: string): Record<string, string> {
    if (!key) return {}
    if (!/^https:\/\//i.test(url) && !LOCAL.test(url)) {
        throw new Error("This address isn't encrypted, so your API key could be read on the way. Use one that starts with https://")
    }
    return { Authorization: `Bearer ${key}` }
}

function buildRequest(o: StreamOptions): Request {
    const msgs = history(o.messages)
    const system = o.systemPrompt.trim()
    switch (o.provider) {
        case "gemini": {
            if (!o.apiKey) throw new Error("No Gemini API key set. Open settings (gear icon) to add one.")
            const body: Record<string, unknown> = {
                contents: msgs.map((m) => ({
                    role: m.role === "user" ? "user" : "model",
                    parts: [{ text: m.content }],
                })),
            }
            if (o.thoughts) body.generationConfig = { thinkingConfig: { includeThoughts: true } }
            if (system) body.systemInstruction = { parts: [{ text: system }] }
            return {
                url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(o.model)}:streamGenerateContent?alt=sse`,
                headers: { "x-goog-api-key": o.apiKey },
                body,
                kind: "sse",
                parse: parseGemini,
            }
        }
        case "openai": {
            const base = trimSlash(o.baseUrl) || "https://api.openai.com/v1"
            const messages = [
                ...(system ? [{ role: "system", content: system }] : []),
                ...msgs.map((m) => ({ role: m.role, content: m.content })),
            ]
            return {
                url: `${base}/chat/completions`,
                headers: keyHeader(base, o.apiKey),
                body: { model: o.model, messages, stream: true },
                kind: "sse",
                parse: parseOpenAI,
            }
        }
        case "ollama": {
            const base = trimSlash(o.baseUrl) || "http://localhost:11434"
            const messages = [
                ...(system ? [{ role: "system", content: system }] : []),
                ...msgs.map((m) => ({ role: m.role, content: m.content })),
            ]
            return {
                url: `${base}/api/chat`,
                headers: keyHeader(base, o.apiKey),
                body: { model: o.model, messages, stream: true, ...(o.thoughts ? { think: true } : {}) },
                kind: "ndjson",
                parse: parseOllama,
            }
        }
    }
}

let session: Soup.Session | null = null
function getSession() {
    if (!session) {
        session = new Soup.Session({ timeout: 120, idle_timeout: 60 })
        session.set_user_agent("ags-shell-ai/1.0")
    }
    return session
}

const isCancelled = (e: unknown) =>
    e instanceof GLib.Error && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)

const decoder = new TextDecoder("utf-8")

/** Reads a whole stream (used for HTTP error bodies). */
function readAll(stream: Gio.InputStream, cancellable: Gio.Cancellable, cb: (text: string) => void) {
    const out = Gio.MemoryOutputStream.new_resizable()
    out.splice_async(
        stream,
        Gio.OutputStreamSpliceFlags.CLOSE_SOURCE | Gio.OutputStreamSpliceFlags.CLOSE_TARGET,
        GLib.PRIORITY_DEFAULT,
        cancellable,
        (_o, res) => {
            try {
                out.splice_finish(res)
                const bytes = out.steal_as_bytes()
                cb(decoder.decode(bytes.toArray()))
            } catch {
                cb("")
            }
        },
    )
}

/** Models that rejected a request for thoughts, so later messages don't try again. */
const noThoughts = new Set<string>()

/**
 * Starts a streaming chat completion. Fully asynchronous; returns the
 * cancellable that aborts the request.
 */
export function streamChat(opts: StreamOptions, handlers: StreamHandlers): Gio.Cancellable {
    const cancellable = new Gio.Cancellable()
    const splitter = new ThinkSplitter()
    const emit = (r: { text: string; thought: string }) => {
        if (r.thought) handlers.onThought(r.thought)
        if (r.text) handlers.onDelta(r.text)
    }
    let finished = false
    const finish = (result: { cancelled: boolean; error?: string }) => {
        if (finished) return
        finished = true
        emit(splitter.flush())
        handlers.onDone(result)
    }
    const modelKey = `${opts.provider}/${opts.model}`
    startRequest({ ...opts, thoughts: opts.thoughts && !noThoughts.has(modelKey) })
    return cancellable

    function startRequest(opts: StreamOptions) {
        let req: Request
        let msg: Soup.Message | null
        try {
            req = buildRequest(opts)
            msg = Soup.Message.new("POST", req.url)
            if (!msg) throw new Error(`Invalid URL: ${req.url}`)
        } catch (e) {
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                finish({ cancelled: false, error: e instanceof Error ? e.message : String(e) })
                return GLib.SOURCE_REMOVE
            })
            return
        }

        const message = msg
        message.request_headers.append("Accept", req.kind === "sse" ? "text/event-stream" : "application/x-ndjson")
        for (const [k, v] of Object.entries(req.headers)) message.request_headers.append(k, v)
        message.set_request_body_from_bytes(
            "application/json",
            new GLib.Bytes(new TextEncoder().encode(JSON.stringify(req.body))),
        )

        const handle = (payload: string): boolean => {
            let r: ParseResult
            try {
                r = req.parse(payload)
            } catch {
                return false // malformed chunk; ignore
            }
            if (r.error) {
                finish({ cancelled: false, error: r.error })
                cancellable.cancel()
                return true
            }
            if (r.thought) handlers.onThought(r.thought)
            if (r.text) emit(splitter.push(r.text))
            if (r.done) {
                finish({ cancelled: false })
                return true
            }
            return false
        }

        getSession().send_async(message, GLib.PRIORITY_DEFAULT, cancellable, (s, res) => {
            let stream: Gio.InputStream
            try {
                stream = s!.send_finish(res)
            } catch (e) {
                if (isCancelled(e)) return finish({ cancelled: true })
                return finish({ cancelled: false, error: e instanceof Error ? e.message : String(e) })
            }

            // get_status() throws for codes missing from Soup.Status, such as 429
            const status = message.status_code
            if (status < 200 || status >= 300) {
                readAll(stream, cancellable, (body) => {
                    if (cancellable.is_cancelled()) return finish({ cancelled: true })
                    if (status === 400 && opts.thoughts && /think|thought/i.test(body)) {
                        noThoughts.add(modelKey)
                        return startRequest({ ...opts, thoughts: false })
                    }
                    finish({
                        cancelled: false,
                        error: httpErrorMessage(status, message.get_reason_phrase() ?? "", body),
                    })
                })
                return
            }

            const data = new Gio.DataInputStream({ base_stream: stream, close_base_stream: true })
            let stop = false
            const sse = new SseDecoder((payload) => {
                if (!stop) stop = handle(payload)
            })

            const close = () => data.close_async(GLib.PRIORITY_DEFAULT, null, () => {})

            const next = () => {
                data.read_line_async(GLib.PRIORITY_DEFAULT, cancellable, (d, r) => {
                    let line: string | null
                    try {
                        const [bytes] = d!.read_line_finish(r)
                        line = bytes === null ? null : decoder.decode(bytes).replace(/\r$/, "")
                    } catch (e) {
                        close()
                        if (isCancelled(e)) return finish({ cancelled: !finished })
                        return finish({ cancelled: false, error: e instanceof Error ? e.message : String(e) })
                    }

                    if (line === null) {
                        if (req.kind === "sse") sse.flush()
                        close()
                        return finish({ cancelled: false })
                    }

                    if (req.kind === "sse") sse.push(line)
                    else if (line.trim() !== "") stop = handle(line)

                    if (stop) {
                        close()
                        return
                    }
                    next()
                })
            }
            next()
        })
    }
}
