// The Web tab of the AI window, with a real browser and a fake website, see tests/pc/web.py.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import Soup from "gi://Soup?version=3.0"
import { exists, HOME, readText, sh, STATE_DIR, writeText } from "../../shared/lib/util"
import { notifications } from "../../shared/services/desktop/notifications"
import { showAi, toggleAi } from "../../shared/services/windows"
import { settings } from "../../shared/settings/options"
import { config, domainOf, isSiteAllowed, normalizeUrl, siteOf } from "../../windows/ai/web/config"
import { favicons } from "../../windows/ai/web/favicons"
import { askPermission, questions } from "../../windows/ai/web/permissions"
import { loadWebKit, WebKitNS, WebView } from "../../windows/ai/web/webkit"
import { all, area, called, equal, forgetCalls, has, mayLog, ok, press, sleep, test, textsIn, until, widgets } from "../lib"
import { closeFileWindows, pickFile } from "../screens"

const SITE = "http://127.0.0.1:11434"
const win = () => Gtk.Window.list_toplevels().find((w) => (w as Gtk.Window).name === "ai") as Gtk.Window
const shown = () => textsIn(win()).join("\n")
let W: WebKitNS
const view = () => [...widgets(win())].find((w) => w instanceof W.WebView) as WebView | undefined
const js = (code: string) =>
    new Promise<string>((done, failed) =>
        view()!.evaluate_javascript(code, -1, null, null, null, (v, res) => {
            try {
                done(v!.evaluate_javascript_finish(res).to_string())
            } catch (e) {
                failed(e)
            }
        }),
    )
const untilLoaded = (path: string) => until(() => view()?.uri?.endsWith(path) && !view()!.is_loading, () => `it shows ${view()?.uri}: ${shown()}`, 15000)
const go = async (path: string) => {
    view()!.load_uri(SITE + path)
    await untilLoaded(path)
}

area("ai-web", () => {
    test("reads addresses in only one way", () => {
        for (const [text, url] of [
            ["Claude.ai/new", "https://claude.ai/new"],
            ["HTTP://Example.com:80/A?b#c", "http://example.com:80/A?b#c"],
            ["http://[::1]:8080", "http://[::1]:8080"],
            ["аpple.com", "https://xn--pple-43d.com"],
            ["https://a.com\\@b.com", null],
            ["https://me@b.com", null],
            ["file:///etc/passwd", null],
            ["javascript:alert(1)", null],
            ["", null],
        ] as const) equal(normalizeUrl(text), url, text)
        equal([siteOf("https://claude.ai/new?x"), domainOf("https://claude.ai:1/new"), siteOf("nothing here")], ["https://claude.ai", "claude.ai:1", ""])
        ok(isSiteAllowed("https://claude.ai/x") && !isSiteAllowed("http://claude.ai/x"))
    })

    test("a site is only opened after you say so", async () => {
        W = (await loadWebKit())!
        settings.ai.tab.set("web")
        showAi()
        await until(() => win()?.visible)
        await until(() => shown().includes("Open this website?"), shown)
        has(shown(), SITE)
        ok(!view())
        await sleep(600)
        press(win(), "Open")
        await until(view, shown, 10000)
        await untilLoaded("/page")
        ok(isSiteAllowed(SITE))
        has(shown(), "127.0.0.1:11434")
        // The page is wider than the chat.
        await until(() => view()!.zoom_level < 1, () => `zoom ${view()!.zoom_level}, width ${view()!.get_width()}`)
    })

    test("a page has to ask for the microphone", async () => {
        await until(() => questions.peek().length, "it didn't ask")
        has(shown(), "127.0.0.1:11434 wants to use your microphone")
        await sleep(600)
        press(win(), "Don't allow")
        await until(() => view()!.title === "denied", () => view()!.title)
        equal(questions.peek(), [])
        // A new page may ask again, and a yes counts until the shell restarts.
        await go("/page?2")
        await until(() => questions.peek().length, "it didn't ask again")
        await sleep(600)
        press(win(), "Allow")
        await until(() => view()!.title !== "Fake chatbot", "no answer")
        await go("/page?3")
        await until(() => view()!.title !== "Fake chatbot", "no answer")
        equal(questions.peek(), [])
        for (const [code, what] of [
            ["navigator.geolocation.getCurrentPosition(() => {}); 1", "know where you are"],
            ["Notification.requestPermission(); 1", "send notifications"],
        ]) {
            await js(code)
            await until(() => questions.peek().some((q) => q.what === what), `no question: ${what}`)
            for (const q of questions.peek()) q.answer(false)
        }
        // What the fake site has no way to ask for
        const answers: string[] = []
        const request = (type: { prototype: object }, more = {}) =>
            Object.assign(Object.create(type.prototype), { allow: () => answers.push("yes"), deny: () => answers.push("no"), ...more })
        askPermission(W, view()!, request(W.ClipboardPermissionRequest))
        askPermission(W, view()!, request(W.WebsiteDataAccessPermissionRequest, { get_requesting_domain: () => "other.example" }))
        // Names of microphones, for a site that may use one
        askPermission(W, view()!, request(W.DeviceInfoPermissionRequest))
        askPermission(W, view()!, request(W.PointerLockPermissionRequest))
        askPermission(Object.assign(Object.create(W), { user_media_permission_is_for_display_device: () => true }), view()!, request(W.UserMediaPermissionRequest))
        equal(questions.peek().map((q) => q.what), ["read what you copied", "share its login with other.example", "see your screen"])
        for (const q of questions.peek()) q.answer(true)
        equal(answers, ["yes", "no", "yes", "yes", "yes"])
        await js("navigator.mediaDevices.enumerateDevices(); 1")
        await sleep(200)
        equal(questions.peek(), [])
    })

    test("links, files and dialogs of a page", async () => {
        forgetCalls()
        await js("window.open('https://example.com/new'); 1")
        await called("https://example.com/new")
        await js("location.href = '/file.pdf'; 1")
        const told = () => notifications.peek().map((n) => `${n.summary}: ${n.body}`).join("\n")
        await until(() => told().includes("notes.pdf from 127.0.0.1:11434"), told)
        await js("location.href = '/file.pdf'; 1")
        await until(() => told().includes("notes (2).pdf"), told)
        ok(exists(`${HOME}/Downloads/notes (2).pdf`))

        writeText("/tmp/one.txt", "1")
        for (const many of [false, true]) {
            await js(`document.body.innerHTML = '<input type=file ${many ? "multiple" : ""}>'; document.querySelector("input").click(); 1`)
            await pickFile("/tmp/one.txt")
            await sleep(300)
            equal(await js("String(document.querySelector('input').files.length)"), "1", String(many))
            await js("document.querySelector('input').click(); 1")
            await pickFile(null)
        }
        const windows = () => Gtk.Window.list_toplevels().filter((w) => w.visible && /Print|ColorChooser/.test(String(w))) as Gtk.Window[]
        await js("document.body.innerHTML = '<input type=color value=#ff0000>'; 1")
        await sleep(500)
        for (const code of ["document.querySelector('input').click(); 1", "print(); 1"]) {
            await js(code)
            const dialog = await until(() => windows()[0], () => `no window after ${code}, only ${Gtk.Window.list_toplevels().map(String).join()}`)
            // Only one at a time
            await js(code)
            await sleep(200)
            equal(windows().length, 1)
            dialog.close()
            await until(() => !windows().length)
        }
        closeFileWindows()
    })

    test("the buttons over the page", async () => {
        await go("/page?4")
        press(win(), "Back")
        await until(() => !view()!.uri!.endsWith("?4"))
        press(win(), "Reload")
        forgetCalls()
        press(win(), "Open in browser")
        await called(SITE)
        view()!.load_uri("http://localhost:11434/page")
        await until(() => textsIn(win()).includes("Other site"), shown)
        // Nobody opens the page again when it stops two times in a row.
        await go("/page?5")
        mayLog("WebProcess")
        const stop = () => sh(["bash", "-c", "kill -9 $(pgrep -f [W]ebKitWebProcess)"])
        let loads = 0
        view()!.connect("load-changed", (_, event) => void (event === W.LoadEvent.FINISHED && loads++))
        // WebKit ends the whole program when its next process, which it starts ahead, is stopped too early.
        await sleep(2500)
        await stop()
        await until(() => loads, "it didn't come back", 10000)
        equal(await js("document.querySelector('div').textContent"), "Hello")
        await sleep(2500)
        const before = loads
        await stop()
        await sleep(1000)
        equal(loads, before)
        await go("/page?6")
    })

    test("the list of chatbots", async () => {
        // The icon of a site comes from Google, which isn't there.
        const real = Soup.Message.new
        Soup.Message.new = (method: string, url: string) => real(method, url.includes("fine") ? `${SITE}/icon.png` : `${SITE}/gone`)
        mayLog("favicon for")
        equal(Object.keys(favicons.peek()), ["chatgpt.com"])
        press(win(), "Choose another chatbot")
        await sleep(300)
        const [name, url] = all(win(), Gtk.Entry, (e) => e.get_mapped() && ["Name", "URL"].includes(e.placeholderText ?? ""))
        const add = (n: string, u: string) => {
            name.text = n
            name.emit("activate")
            url.text = u
            url.emit("activate")
        }
        add("", "fine.example.org")
        equal(config.providers.length, 2)
        add("Fine", "fine.example.org")
        add("Other", "other.example.org")
        equal([config.providers.length, name.text], [4, ""])
        await until(() => favicons.peek()["fine.example.org"], "no icon")
        equal(favicons.peek()["other.example.org"], undefined)
        const removeLast = async () => {
            all(win(), Gtk.Button, (b) => b.has_css_class("ai-web-remove")).at(-1)!.emit("clicked")
            await sleep(150)
        }
        await removeLast()
        await removeLast()
        await until(() => !exists(`${GLib.get_user_cache_dir()}/ags-ai-chat/favicons/fine.example.org.png`))
        equal(config.providers.map((p) => p.name), ["ChatGPT", "Mine"])
        Soup.Message.new = real
        press(win(), "Open Mine")
        await untilLoaded("/page")
        has(readText(`${STATE_DIR}/web-chats.json`), "127.0.0.1")
        // One that came from somewhere else can be thrown away.
        config.providers.push({ name: "Strange", badge: "S", url: "https://strange.example" })
        add("New", "http://localhost:11434/page")
        await sleep(200)
        press(win(), "Choose another chatbot")
        await sleep(300)
        press(win(), "Open Strange")
        await until(() => shown().includes("Open this website?"))
        await sleep(600)
        press(win(), "Remove")
        await sleep(200)
        ok(!config.providers.some((p) => p.name === "Strange") && !shown().includes("Open this website?"))
        // It rests while it can't be seen.
        settings.ai.tab.set("chat")
        await until(() => !view()!.visible)
        toggleAi()
    })
})
