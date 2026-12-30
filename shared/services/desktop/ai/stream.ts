// Sends a conversation and passes the answer on while it arrives.
import Soup from "gi://Soup?version=3.0"
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { ChatMessage } from "./history"
import {
    httpErrorMessage,
    parseGemini,
    parseOllama,
    parseOpenAI,
    ParseResult,
    SseDecoder,
    ThinkSplitter,
} from "./parsers"
import { DEFAULT_URLS, ProviderId } from "./providers"
import { isAllowed } from "./servers"

interface StreamOptions {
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

interface StreamHandlers {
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
        throw new Error("Others could steal your API key, because this address isn't encrypted. Use an address that starts with https://")
    }
    return { Authorization: `Bearer ${key}` }
}

function buildRequest(o: StreamOptions): Request {
    const msgs = history(o.messages)
    const system = o.systemPrompt.trim()
    switch (o.provider) {
        case "gemini": {
            if (!o.apiKey) throw new Error("You need a Gemini API key. You can add one in the settings of the chat.")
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
            const base = trimSlash(o.baseUrl) || DEFAULT_URLS.openai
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
            const base = trimSlash(o.baseUrl) || DEFAULT_URLS.ollama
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
            if (!isAllowed(opts.provider, req.url)) throw new Error("Nothing was sent, because you haven't allowed this server yet.")
            // It could lead to a server that isn't allowed.
            msg.add_flags(Soup.MessageFlags.NO_REDIRECT)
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
            if (status >= 300 && status < 400) {
                stream.close_async(GLib.PRIORITY_DEFAULT, null, () => {})
                return finish({ cancelled: false, error: "Your chat was not sent, because this server wants to pass it on to another address. If you trust that address, enter it in the settings of the chat." })
            }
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
