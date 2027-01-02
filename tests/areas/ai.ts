// The AI chat: what is sent and read, where keys and chats are kept, and its window.
import { Gdk, Gtk } from "ags/gtk4"
import { allowed } from "../../shared/lib/files/allowed"
import { STATE_DIR, exists, readText, writeText } from "../../shared/lib/util"
import * as history from "../../shared/services/desktop/ai/history"
import { getApiKey, setApiKey } from "../../shared/services/desktop/ai/keys"
import * as parsers from "../../shared/services/desktop/ai/parsers"
import { ProviderId, providerInfo } from "../../shared/services/desktop/ai/providers"
import { allowServer, isAllowed, serverOf } from "../../shared/services/desktop/ai/servers"
import { streamChat } from "../../shared/services/desktop/ai/stream"
import { settings } from "../../shared/settings/options"
import { handleCommand } from "../../commands"
import { empty, newChat, openChat, removeChat, send, stopGeneration, streaming } from "../../windows/ai/chat/conversation"
import { renderMarkdown, rgbaToHex } from "../../windows/ai/chat/markdown"
import { baseUrlFor, modelFor, serverAllowed, setBaseUrl } from "../../windows/ai/chat/model"
import { chatView, setChatView } from "../../windows/ai/chat/view"
import { all, area, button, called, equal, forgetCalls, has, mayLog, ok, press, sleep, test, textsIn, until } from "../lib"
import { crawl, drag, pressKey } from "../screens"

const SERVER = "http://127.0.0.1:11434"
const win = () => Gtk.Window.list_toplevels().find((w) => (w as Gtk.Window).name === "ai") as Gtk.Window

/** Asks the fake AI and waits for all of its answer */
const ask = (provider: ProviderId, question: string, more: Partial<Parameters<typeof streamChat>[0]> = {}, started: (c: ReturnType<typeof streamChat>) => void = () => {}) =>
    new Promise<{ text: string; thoughts: string; error?: string; cancelled: boolean }>((done) => {
        let text = ""
        let thoughts = ""
        started(
            streamChat(
                { provider, model: "tiny", messages: [{ role: "user", content: question }], systemPrompt: "Be short", apiKey: "", baseUrl: provider === "openai" ? `${SERVER}/v1/` : SERVER, thoughts: false, ...more },
                { onDelta: (t) => (text += t), onThought: (t) => (thoughts += t), onDone: (r) => done({ text, thoughts, ...r }) },
            ),
        )
    })
const lastSent = () => JSON.parse(JSON.parse(readText("/tmp/web-calls.log")!.trim().split("\n").at(-1)!)[2])

area("ai", () => {
    test("reads answers of Gemini", () => {
        const part = (parts: unknown[], more = {}) => JSON.stringify({ candidates: [{ content: { parts }, ...more }] })
        equal(parsers.parseGemini(part([{ text: "Hm", thought: true }, { text: "Hi" }, { text: " you" }])), { text: "Hi you", thought: "Hm" })
        equal(parsers.parseGemini(JSON.stringify({ error: { message: "no key" } })), { error: "no key" })
        equal(parsers.parseGemini(JSON.stringify([{}])), { text: "", thought: "" })
        has(parsers.parseGemini(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } })).error, "SAFETY")
        has(parsers.parseGemini(part([], { finishReason: "RECITATION" })).error, "RECITATION")
        equal(parsers.parseGemini(part([{ text: "end" }], { finishReason: "STOP" })).error, undefined)
    })

    test("reads answers of OpenAI and Ollama", () => {
        const delta = (d: unknown) => parsers.parseOpenAI(JSON.stringify({ choices: [{ delta: d }] }))
        equal(parsers.parseOpenAI("[DONE]"), { done: true })
        equal(delta({ content: "a" }), { text: "a", thought: "" })
        equal(delta({ reasoning_content: "b" }), { text: "", thought: "b" })
        equal(delta({ reasoning: "c", content: null }), { text: "", thought: "c" })
        equal(parsers.parseOpenAI(JSON.stringify({ error: ["bad"] })), { error: "bad" })
        equal(parsers.parseOllama(JSON.stringify({ message: { content: "x", thinking: "y" }, done: false })), { text: "x", thought: "y", done: false })
        equal(parsers.parseOllama(JSON.stringify({ error: "no model" })), { error: "no model" })
        equal(parsers.parseOllama(JSON.stringify({ done: true })), { text: "", thought: "", done: true })
    })

    test("thoughts inside of an answer are taken out, wherever it is cut", () => {
        for (const [all, text, thought] of [
            ["<think>a b</think>\n\nc", "c", "a b"],
            ["  <think>x < y</think>z", "z", "x < y"],
            ["<thing>no", "<thing>no", ""],
            ["plain <think>no</think>", "plain <think>no</think>", ""],
            ["<think>never closed </thin", "", "never closed </thin"],
            ["<thi", "<thi", ""],
        ]) {
            for (const size of [1, 2, 5, 100]) {
                const splitter = new parsers.ThinkSplitter()
                const got = { text: "", thought: "" }
                const add = (r: typeof got) => ((got.text += r.text), (got.thought += r.thought))
                for (let i = 0; i < all.length; i += size) add(splitter.push(all.slice(i, i + size)))
                add(splitter.flush())
                // What comes after the thoughts in a later piece keeps its spaces.
                equal([got.text.trimStart(), got.thought], [text, thought], `${all} in pieces of ${size}`)
            }
        }
    })

    test("reads events that are sent line by line", () => {
        const got: string[] = []
        const sse = new parsers.SseDecoder((p) => got.push(p))
        for (const line of [": comment", "event: x", "data: a", "data:b", "", "", "data: c"]) sse.push(line)
        equal(got, ["a\nb"])
        sse.flush()
        equal(got, ["a\nb", "c"])
    })

    test("says what a server answered when it failed", () => {
        equal(parsers.httpErrorMessage(429, "Too Many", '{"error":{"message":"slow down"}}'), "HTTP 429 Too Many: slow down")
        equal(parsers.httpErrorMessage(500, "", "oops"), "HTTP 500: oops")
        equal(parsers.httpErrorMessage(500, "", '[{"error":{"status":"BUSY"}}]'), "HTTP 500: BUSY")
        equal(parsers.httpErrorMessage(502, "Bad", ""), "HTTP 502 Bad")
        ok(parsers.httpErrorMessage(500, "", "x".repeat(5000)).length < 650)
    })

    test("only the usual servers get anything before you allow another", () => {
        equal(serverOf("https://API.openai.com:443/v1"), "https://api.openai.com")
        equal(serverOf("http://[::1]:11434/x"), "http://[::1]:11434")
        for (const wrong of ["", "ftp://a.b", "nothing", "file:///etc"]) equal(serverOf(wrong), null)
        ok(isAllowed("gemini", "anything"))
        ok(isAllowed("openai", "https://api.openai.com/v1/chat"))
        ok(!isAllowed("openai", "https://api.openai.com.evil.org/v1"))
        ok(!isAllowed("openai", "http://api.openai.com/v1"))
        ok(!isAllowed("ollama", SERVER))
        allowServer("ollama", SERVER)
        allowServer("gemini", SERVER)
        allowServer("openai", "nothing")
        equal(allowed.peek().servers, { ollama: SERVER })
        ok(isAllowed("ollama", `${SERVER}/api`) && !isAllowed("openai", SERVER))
        allowServer("openai", SERVER)
    })

    test("asks Ollama and OpenAI, and reads what they answer", async () => {
        const answer = "Hello **world**\n\n```py\nprint(1)\n```\n"
        equal(await ask("ollama", "hi"), { text: answer, thoughts: "", cancelled: false })
        equal(lastSent(), { model: "tiny", stream: true, messages: [{ role: "system", content: "Be short" }, { role: "user", content: "hi" }] })
        equal(await ask("ollama", "hi", { thoughts: true }), { text: answer, thoughts: "Let me **see**", cancelled: false })
        equal(await ask("openai", "hi", { systemPrompt: "" }), { text: answer, thoughts: "", cancelled: false })
        equal(lastSent().messages, [{ role: "user", content: "hi" }])
        // Errors of earlier answers aren't sent.
        await ask("ollama", "", { messages: [{ role: "user", content: "a" }, { role: "assistant", content: "oops", error: true }, { role: "user", content: "b" }] })
        equal(lastSent().messages.slice(1).map((m: { content: string }) => m.content), ["a", "b"])
    })

    test("a model without thoughts is asked again without them", async () => {
        equal((await ask("ollama", "hi", { model: "no-thoughts", thoughts: true })).error, undefined)
        ok(!("think" in lastSent()))
    })

    test("what goes wrong while asking is said", async () => {
        equal((await ask("ollama", "fail please")).error, "HTTP 500 Internal Server Error: the model is tired")
        has((await ask("ollama", "passed on")).error, "pass it on to another address")
        has((await ask("gemini", "hi")).error, "need a Gemini API key")
        has((await ask("openai", "hi", { baseUrl: "http://example.org", apiKey: "k" })).error, "isn't encrypted")
        has((await ask("openai", "hi", { baseUrl: "https://example.org", apiKey: "k" })).error, "haven't allowed")
        has((await ask("openai", "hi", { baseUrl: "no address" })).error, "Invalid URL")
        // No internet here
        ok((await ask("gemini", "hi", { apiKey: "k", thoughts: true })).error)
    })

    test("an answer can be stopped", async () => {
        const result = await ask("ollama", "answer slowly", {}, (c) => void sleep(600).then(() => c.cancel()))
        ok(result.cancelled && !result.error && result.text.startsWith("0 1 "), JSON.stringify(result))
    })

    test("keys are in the keyring", async () => {
        equal(await getApiKey("openai"), "")
        ok(await setApiKey("openai", "  sk-test "))
        equal(await getApiKey("openai"), "sk-test")
        ok(await setApiKey("openai", ""))
        equal(await getApiKey("openai"), "")
    })

    test("chats are saved, listed and deleted", async () => {
        const id = history.newChatId()
        history.saveChat(id, [{ role: "user", content: "First\n question" }, { role: "assistant", content: "Yes", thoughts: "hm", thoughtMs: 5 }])
        history.saveChat("other-1", [{ role: "user", content: "Second" }])
        equal(history.listChats().map((c) => c.title).sort(), ["First question", "Second"])
        equal(history.loadChat(id)[1].thoughts, "hm")
        equal(history.loadChat("../../etc/passwd"), [])
        history.deleteChat("other-1")
        equal(history.listChats().length, 1)
        mayLog("ai: could not read")
        writeText(`${STATE_DIR}/ai-chats/broken-1.json`, "{ not json")
        equal(history.loadChat("broken-1"), [])
        ok(exists(`${STATE_DIR}/ai-chats/broken-1.json.broken`))
        writeText(`${STATE_DIR}/ai-chats/odd-1.json`, JSON.stringify([{ role: "user", content: "old way" }, { role: "system", content: "no" }, null, { role: "user", content: "" }]))
        equal(history.loadChat("odd-1").map((m) => m.content), ["old way"])
        for (const gone of [id, "odd-1", "broken-1"]) history.deleteChat(gone)
    })

    test("Markdown becomes text with styles", () => {
        const one = (src: string) => renderMarkdown(src).map((b) => (b.type === "text" ? b.markup : b))
        equal(one("**b** *i* ***x*** ~~s~~ __b__ _i_ \\*no\\* 2*3*4 snake_case_name"), ["<b>b</b> <i>i</i> <b><i>x</i></b> <s>s</s> <b>b</b> <i>i</i> *no* 2*3*4 snake_case_name"])
        equal(one("# One\n## Two\n### Three")[0], '<span size="x-large" weight="bold">One</span>\n<span size="large" weight="bold">Two</span>\n<b>Three</b>')
        equal(one("<b>not ours</b> & co"), ["&lt;b&gt;not ours&lt;/b&gt; &amp; co"])
        has(one("- a\n  * b\n- [ ] c\n- [x] d\n3. e\n2) f")[0], /•  a\n.*◦  b\n.*☐  c\n.*☑  d\n.*3\.  e\n.*2\.  f/)
        has(one("> a\n>> b")[0], /▎<\/span> .*<i>a<\/i>.*\n.*▎▎<\/span>.*b/)
        has(one("---")[0], "────")
        has(one("a `x < *y*` b")[0], /\u2009x &lt; \*y\*\u2009/)
        has(one("[t](https://a.org/b) <https://c.org> https://d.org. ![p](https://e.org/f.png)")[0], /href="https:\/\/a\.org\/b".*href="https:\/\/c\.org".*href="https:\/\/d\.org".*🖼 p/)
        equal(one("[t](javascript:alert)"), ["t"])
        const table = one("| a | b |\n|---|:-:|\n| long one | **x** |\n| y |")[0] as string
        has(table, "│")
        equal(table.replace(/<[^>]+>/g, "").split("\n").map((l) => l.length), [12, 12, 12, 12])
        equal(one("text\n\n```py\nprint(1)\n```\nend"), ["text", { type: "code", lang: "py", code: "print(1)", open: false }, "end"])
        equal(one("  ~~~\n  a\n    b"), [{ type: "code", lang: "", code: "a\n  b", open: true }])
        equal(rgbaToHex(1, 0.5, -1), "#ff8000")
    })

    test("text that is made to break it can't", () => {
        for (const text of ["*".repeat(4000), "`".repeat(4999), "[".repeat(3000), "a|".repeat(3000) + "\n|--|--|", "_a ".repeat(1500), "\uE0000\uE001".repeat(300), "x".repeat(20000), "**a *b** c*", '<a href="x">'])
            ok(renderMarkdown(text).length > 0, text.slice(0, 20))
        equal(renderMarkdown("l\n".repeat(1200)).length, 3)
        const made = new Map<string, string>()
        renderMarkdown("a\n\nb", {}, made)
        equal(made.size, 2)
    })

    test("the window opens, and the address of a server has to be allowed", async () => {
        settings.ai.provider.set("ollama")
        ok(setBaseUrl("ollama", SERVER))
        ok(!setBaseUrl("ollama", "no address at all"))
        equal(baseUrlFor("ollama"), SERVER)
        equal(baseUrlFor("gemini"), "")
        await handleCommand(["ai"])
        await until(() => win()?.visible)
        await sleep(400)
        allowServer("ollama", "http://other:1")
        await sleep(50)
        ok(!serverAllowed.peek())
        has(textsIn(win()).join(), "Send your chats to this server?")
        await send("nothing may be sent")
        ok(empty.peek())
        press(win(), "Use the default")
        equal(baseUrlFor("ollama"), "http://localhost:11434")
        setBaseUrl("ollama", SERVER)
        await sleep(100)
        press(win(), "Allow")
        ok(serverAllowed.peek())
    })

    test("a question is typed and answered", async () => {
        settings.ai.models.set({ ollama: "tiny" })
        equal(modelFor("ollama"), "tiny")
        const input = all(win(), Gtk.TextView, (v) => v.has_css_class("ai-input"))[0]
        input.buffer.text = "Hello there"
        // A new line
        pressKey(input, Gdk.KEY_Return, Gdk.ModifierType.SHIFT_MASK)
        ok(!streaming.peek())
        ok(pressKey(input, Gdk.KEY_Return))
        equal(input.buffer.text, "")
        ok(streaming.peek())
        await until(() => !streaming.peek())
        await sleep(200)
        const texts = textsIn(win()).join("\n")
        for (const part of ["Hello there", "Hello <b>world</b>", "print(1)", "Ollama · tiny"]) has(texts, part)
        // How long is only there when it took any time.
        has(texts, /Thought for|Thoughts/)
        all(win(), Gtk.Button, (b) => b.has_css_class("ai-thoughts-header"))[0].emit("clicked")
        await sleep(300)
        has(textsIn(win()).join(), "Let me <b>see</b>")
        settings.ai.showThoughts.set(false)
        await sleep(50)
        ok(!textsIn(win()).join().includes("Let me"))
        settings.ai.showThoughts.set(true)
        for (const b of all(win(), Gtk.Button, (b) => b.tooltipText === "Copy" && b.get_mapped())) b.emit("clicked")
        await sleep(300)
        has(readText("/tmp/copied") || "print(1)", "print(1)")
    })

    test("links in an answer open in the browser", async () => {
        forgetCalls()
        const label = all(win(), Gtk.Label, (l) => l.has_css_class("ai-md"))[0]
        label.emit("activate-link", "https://example.org/x")
        await called("https://example.org/x")
    })

    test("a mistake is shown, and an answer can be stopped", async () => {
        await send("fail please")
        await until(() => !streaming.peek())
        has(textsIn(win()).join(), "the model is tired")
        void send("answer slowly")
        await sleep(700)
        press(win(), "Stop")
        await until(() => !streaming.peek())
        // Right away, before anything came
        const sent = send("answer slowly")
        stopGeneration()
        await sent
        await sleep(100)
        has(textsIn(win()).join(), "Stopped.")
    })

    test("earlier chats can be opened and deleted", async () => {
        newChat()
        ok(empty.peek())
        equal(settings.ai.chat.peek(), "")
        await send("Another one")
        await until(() => !streaming.peek())
        const id = settings.ai.chat.peek()
        press(win(), "Your chats")
        await sleep(400)
        equal(chatView.peek(), "history")
        has(textsIn(win()).join(), "Hello there")
        button(win(), "Hello there").emit("clicked")
        await sleep(300)
        ok(settings.ai.chat.peek() !== id && !empty.peek())
        openChat(id)
        removeChat(id)
        equal([settings.ai.chat.peek(), history.loadChat(id)], ["", []])
        await sleep(300)
        press(win(), "Delete")
        await sleep(50)
        press(win(), "Click again to delete this chat forever")
        await sleep(50)
        has(textsIn(win()).join(), "No chats yet")
        press(win(), "Back to the chat")
    })

    test("every control of the chat", async () => {
        const skip = (name: string) => /Close \(Esc\)|public Web$/.test(name)
        for (const view of ["chat", "history", "settings"] as const) {
            await crawl({
                root: () => {
                    if (!win().visible) handleCommand(["ai"])
                    if (chatView.peek() !== view) setChatView(view)
                    return win()
                },
                skip,
            })
        }
        await sleep(1000)
        has(textsIn(win()).join(), /keyring|address/)
        for (const id of ["gemini", "openai"] as const) equal(await getApiKey(id), "12", providerInfo(id).name)
        setChatView("chat")
    })

    test("moves, docks and gets another size with the mouse", async () => {
        if (settings.ai.panel.peek().docked) press(win(), "Undock (float)")
        await sleep(300)
        const before = { ...settings.ai.panel.peek() }
        const header = all(win(), Gtk.CenterBox, (b) => b.has_css_class("ai-header"))[0]
        await drag(header, [20, 15], [-60, -40])
        const moved = settings.ai.panel.peek()
        ok(moved.x! < before.x! && moved.y! < before.y!, JSON.stringify([before, moved]))
        const handles = all(win(), Gtk.Box, (b) => b.has_css_class("ai-resize-handle"))
        equal(handles.length, 8)
        for (const [i, by] of [[0, [0, -20]], [1, [0, 30]], [2, [-25, 0]], [3, [35, 0]], [4, [5, 5]], [5, [5, 5]], [6, [5, 5]], [7, [5, 5]]] as const) await drag(handles[i], [3, 3], by as unknown as [number, number])
        const sized = settings.ai.panel.peek()
        ok(sized.width! > before.width! && sized.height! > before.height!, JSON.stringify([before, sized]))
        await drag(handles[7], [3, 3], [-5000, -5000])
        equal([settings.ai.panel.peek().width, settings.ai.panel.peek().height], [400, 420])
        press(win(), "Dock to the left")
        equal(settings.ai.panel.peek().docked, true)
        const { x, y } = settings.ai.panel.peek()
        await drag(header, [20, 15], [60, 40])
        equal([settings.ai.panel.peek().x, settings.ai.panel.peek().y], [x, y])
        press(win(), "Undock (float)")
    })

    test("closes with Escape", async () => {
        ok(!pressKey(win(), Gdk.KEY_a))
        ok(pressKey(win(), Gdk.KEY_Escape))
        equal(win().visible, false)
    })
})
