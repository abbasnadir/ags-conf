// The AI chat when something goes wrong: the connection breaks, the server gives up, and there is no keyring.
import { Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import { sh } from "../../shared/lib/util"
import { ChatMessage, loadChat } from "../../shared/services/desktop/ai/history"
import { getApiKey, setApiKey } from "../../shared/services/desktop/ai/keys"
import { ProviderId } from "../../shared/services/desktop/ai/providers"
import { allowServer } from "../../shared/services/desktop/ai/servers"
import { streamChat } from "../../shared/services/desktop/ai/stream"
import { settings } from "../../shared/settings/options"
import { handleCommand } from "../../commands"
import { newChat, send, stopGeneration, streaming } from "../../windows/ai/chat/conversation"
import { setBaseUrl } from "../../windows/ai/chat/model"
import { setChatView } from "../../windows/ai/chat/view"
import { all, area, equal, has, mayLog, ok, sleep, test, textsIn, until } from "../lib"

const SERVER = "http://127.0.0.1:11434"
const win = () => Gtk.Window.list_toplevels().find((w) => (w as Gtk.Window).name === "ai") as Gtk.Window
const ask = (provider: ProviderId, question: string, more: Partial<Parameters<typeof streamChat>[0]> = {}, started: (c: Gio.Cancellable) => void = () => {}) =>
    new Promise<{ text: string; error?: string; cancelled: boolean }>((done) => {
        let text = ""
        const baseUrl = provider === "openai" ? `${SERVER}/v1` : SERVER
        const options = { provider, model: "tiny", messages: [{ role: "user", content: question }] as ChatMessage[], systemPrompt: "", apiKey: "", baseUrl, thoughts: false, ...more }
        started(streamChat(options, { onDelta: (t) => (text += t), onThought: () => {}, onDone: (r) => done({ text, ...r }) }))
    })
const stopAfter = (ms: number) => (c: Gio.Cancellable) => void sleep(ms).then(() => c.cancel())
const answer = async (question: string) => {
    await send(question)
    await until(() => !streaming.peek(), "it never ends", 10000)
    await sleep(100)
    return textsIn(win()).join("\n")
}

area("ai-trouble", () => {
    test("an answer that breaks off keeps what has arrived", async () => {
        allowServer("ollama", SERVER)
        allowServer("openai", SERVER)
        const cut = await ask("ollama", "breaks off")
        ok(cut.text === "The beginning" && !cut.cancelled, JSON.stringify(cut))
        equal(await ask("ollama", "gives up"), { text: "Half", error: "out of memory", cancelled: false })
        equal(await ask("openai", "without an end"), { text: "all of it", cancelled: false })
    })

    test("it can be stopped at any time", async () => {
        equal(await ask("ollama", "takes long", {}, stopAfter(200)), { text: "", cancelled: true })
        equal(await ask("ollama", "slow error", {}, stopAfter(400)), { text: "", cancelled: true })
        equal(await ask("ollama", "hi", {}, (c) => c.cancel()), { text: "", cancelled: true })
    })

    test("a chat with Gemini has both sides of it", async () => {
        // There is no internet here, so only the error comes back.
        const messages: ChatMessage[] = [{ role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: "c" }]
        ok((await ask("gemini", "", { messages, apiKey: "k", systemPrompt: "Be short" })).error)
        ok((await ask("gemini", "", { messages, apiKey: "k" })).error)
    })

    test("the chat says what happened, below what has arrived", async () => {
        settings.ai.provider.set("ollama")
        settings.ai.models.set({ ollama: "tiny" })
        setBaseUrl("ollama", SERVER)
        await handleCommand(["ai"])
        await until(() => win()?.visible)
        await sleep(300)
        const texts = await answer("gives up")
        ok(texts.indexOf("Half") >= 0 && texts.indexOf("Half") < texts.indexOf("out of memory"), texts)
        await until(() => loadChat(settings.ai.chat.peek()).length === 3, "it wasn't saved")
        equal(loadChat(settings.ai.chat.peek()).map((m) => [m.content, !!m.error]), [["gives up", false], ["Half", false], ["out of memory", true]])
        has(await answer("says nothing"), "The model returned an empty reply.")
        // Another chat is opened while an answer arrives.
        void send("answer slowly")
        await sleep(700)
        const old = settings.ai.chat.peek()
        newChat()
        await until(() => !streaming.peek())
        await sleep(200)
        ok(!textsIn(win()).join().includes("Stopped."))
        await until(() => loadChat(old).at(-1)?.content.startsWith("0 1"), () => JSON.stringify(loadChat(old)))
        // And while it waits for one
        void send("takes long")
        await sleep(300)
        stopGeneration()
        await until(() => !streaming.peek())
        newChat()
    })

    test("without a keyring, keys can't be saved, and you hear about it", async () => {
        mayLog("ai: keyring")
        // Something else has its name now, which knows nothing about keys.
        await sh(["/usr/bin/pkill", "-f", "gnome-keyring-daemon"])
        const id = Gio.bus_own_name(Gio.BusType.SESSION, "org.freedesktop.secrets", Gio.BusNameOwnerFlags.NONE, null, null, null)
        await sleep(500)
        equal([await getApiKey("openai"), await setApiKey("openai", "sk-1"), await setApiKey("openai", "")], ["", false, false])
        setChatView("settings")
        await sleep(500)
        const entry = all(win(), Gtk.PasswordEntry, (e) => e.get_mapped())[0]
        entry.text = "sk-2"
        await until(() => textsIn(win()).some((t) => t.includes("Could not access the keyring")), () => textsIn(win()).join("\n"))
        entry.text = ""
        await sleep(1000)
        Gio.bus_unown_name(id)
    })
})
