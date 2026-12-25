// Reads the answers of the AI services. Nothing here touches the network.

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
