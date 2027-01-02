// The overview: search, calculator, commands, what was copied, and the grid of workspaces.
import { Gdk, Gtk } from "ags/gtk4"
import { appIcon, desktopIcon, findIcon, gicon } from "../../shared/lib/app-icons"
import { appBinary, getApps, launchApp } from "../../shared/lib/apps"
import { dsp, hstate, refOf } from "../../shared/lib/hyprland"
import { HOME, writeText, sh } from "../../shared/lib/util"
import { closePopup, openPopup, popupOpen } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { calcResults, looksLikeMath } from "../../windows/overview/calculator"
import { allApps, refreshProviders, search } from "../../windows/overview/search"
import { monitorArea } from "../../windows/overview/workspace-preview"
import { all, area, called, equal, forgetCalls, has, ok, press, sleep, test, textsIn, until, windowOf } from "../lib"
import { click, crawl, pokeMouse, pressKey } from "../screens"

const win = () => windowOf("overview")
const entry = () => all(win(), Gtk.Entry)[0]
const results = async (text: string) => {
    const s = search(text)
    return [...s.sync, ...((await s.pending?.()) ?? [])]
}
const titles = async (text: string) => (await results(text)).map((r) => r.title)
const windowNamed = (cls: string) => hstate.peek().clients.find((c) => c.class === cls)!
const shown = () => textsIn(win()).join("\n")

area("overview", () => {
    test("knows what is math", () => {
        for (const text of ["1+1", "2 * (3)", "5!", "3.5 km to m", "sqrt(4)", "100 € in $", "20 C to F"]) ok(looksLikeMath(text), text)
        for (const text of ["", "12", "firefox", "2048 game", "1.2.3", "log out", "a+b"]) ok(!looksLikeMath(text), text)
    })

    test("calculates, and copies the answer", async () => {
        const [answer] = await calcResults("2+3*4")
        equal([answer.title, answer.action], ["14", "Copy"])
        forgetCalls()
        answer.activate()
        await called("wl-copy")
        for (const text of ["", "load(x)", "export(a, b)", "command(ls)", "plot(x)"]) equal(await calcResults(text), [])
    })

    test("finds apps, windows, commands and the web", async () => {
        await sh(["mkdir", "-p", `${HOME}/.local/share/applications`])
        writeText(`${HOME}/.local/share/applications/zebra.desktop`, "[Desktop Entry]\nType=Application\nName=Zebra Notes\nComment=Writes things\nIcon=zebra-notes\nExec=/tmp/programs/satty %U\nStartupWMClass=zebra")
        writeText(`${HOME}/.local/share/applications/zeal.desktop`, "[Desktop Entry]\nType=Application\nName=Zeal Terminal\nExec=/tmp/programs/swappy --zeal %U\nTerminal=true\n")
        await until(() => getApps().get_list().some((a) => a.name === "Zebra Notes"), "the new app wasn't found", 8000)
        has(await titles("zebr"), "Zebra Notes")
        has(await titles("zebr"), "Search the web for “zebr”")
        ok(allApps().some((r) => r.title === "Zebra Notes" && r.subtitle === "Writes things"))
        ok((await titles("editor")).some((t) => t.toLowerCase().includes("editor")))
        const web = (await results("a b&c")).at(-1)!
        forgetCalls()
        web.activate()
        await called("a%20b%26c")
        equal(await titles(""), [])
        has((await titles("1+1"))[0], /Search|2/)
    })

    test("runs commands, and completes them", async () => {
        refreshProviders()
        const list = await titles("> satt")
        equal(list.slice(0, 2), ["Run: satt", "Run in terminal"])
        has(list, "satty")
        equal((await titles("> ls -la")).length, 2)
        equal(await titles(">"), (await titles(">")).slice())
        forgetCalls()
        const [run, terminal] = search('> satty "it\'s"').sync
        run.activate()
        await called(/^satty/)
        terminal.activate()
        await called(/^(kitty|foot) .*satty "it's"/)
        // A command without an app comes first.
        has((await titles("bash -c true"))[0], "Run: bash -c true")
    })

    test("finds what was copied", async () => {
        refreshProviders()
        const copied = await results(";")
        equal(copied.map((r) => r.title), ["first copied", "second <b>copied</b>"])
        equal(await titles("; SECOND"), ["second <b>copied</b>"])
        forgetCalls()
        copied[0].activate()
        await called("cliphist decode 1")
    })

    test("apps start, also those for a terminal", async () => {
        const app = (name: string) => getApps().get_list().find((a) => a.name === name)!
        equal(appBinary(app("Zebra Notes")), "satty")
        forgetCalls()
        launchApp(app("Zebra Notes"))
        await called(/^satty/)
        launchApp(app("Zeal Terminal"))
        await called(/^(kitty|foot) .*swappy --zeal/)
    })

    test("finds icons, but not in other files", () => {
        equal(findIcon(""), null)
        equal(findIcon("no-such-icon-at-all"), null)
        equal(findIcon("/etc/passwd"), null)
        const picture = "/src/assets/themes/panda/pictures/leaves-2.png"
        equal([findIcon(picture), findIcon(`file://${picture}`)], [picture, picture])
        equal(appIcon(null), "application-x-executable")
        equal(appIcon("no.such.class"), "application-x-executable")
        ok(appIcon("steam_app_12"))
        ok(desktopIcon(getApps().get_list()[0]))
        ok(gicon(picture).to_string()?.includes("leaves") && gicon("folder").to_string() === "folder")
    })

    test("measures screens that are turned or scaled", () => {
        const screen = { ...hstate.peek().monitors[0], width: 2000, height: 1000, x: 10, y: 20, scale: 2, transform: 1, reserved: [0, 40, 0, 0] as [number, number, number, number] }
        equal(monitorArea(screen), { x: 10, y: 60, w: 500, h: 960 })
        equal(monitorArea(undefined), { x: 0, y: 0, w: 1920, h: 1080 })
    })

    test("is used with the keyboard", async () => {
        openPopup("overview", "search")
        await sleep(500)
        ok(textsIn(win()).length > 5)
        entry().text = "= 2+2"
        await until(() => shown().includes("4\n"), shown())
        entry().text = ";"
        await until(() => shown().includes("first copied"))
        const selected = () => all(win(), Gtk.Button, (b) => b.has_css_class("overview-result")).findIndex((b) => b.has_css_class("active"))
        equal(selected(), 0)
        for (const [key, state, at] of [[Gdk.KEY_Down, 0, 1], [Gdk.KEY_Down, 0, 0], [Gdk.KEY_Up, 0, 1], [Gdk.KEY_Tab, 0, 0], [Gdk.KEY_Tab, 1, 1], [Gdk.KEY_ISO_Left_Tab, 1, 0]] as const) {
            ok(pressKey(entry(), key, state as Gdk.ModifierType))
            equal(selected(), at)
        }
        forgetCalls()
        pressKey(entry(), Gdk.KEY_Return)
        await called("cliphist decode 1")
        ok(!popupOpen("overview").peek())
        await sleep(500)
        equal(entry().text, "")
        openPopup("overview", "zzz qqq")
        await sleep(300)
        equal(entry().text, "zzz qqq")
        for (const mode of ["Run", "Calculator", "Clipboard", "Apps", "Workspaces"]) {
            press(win(), mode)
            await sleep(150)
        }
        equal(entry().text, "")
        ok(!pressKey(entry(), Gdk.KEY_Down))
        closePopup("overview")
    })

    test("windows and workspaces can be clicked", async () => {
        settings.bar.specialWorkspaces.set([{ name: "notes", label: "Notes", icon: "star" }])
        const previews = () => all(win(), Gtk.Box, (b) => b.has_css_class("overview-workspace"))
        const reopen = async () => (openPopup("overview"), await sleep(500))
        await reopen()
        equal(previews().length, 3)
        for (const w of all(win(), Gtk.Widget)) if (w.get_mapped() && !w.has_css_class("overview-workspace")) pokeMouse(w)
        // Empty: goes there
        click(previews()[1], 1, 5, 5)
        await until(() => refOf(hstate.peek().monitors[0].activeWorkspace) === "2")
        await dsp.focusWorkspace(1)
        await reopen()
        click(previews().at(-1)!, 1, 5, 5)
        await until(() => hstate.peek().monitors[0].specialWorkspace.name === "special:notes")
        await dsp.toggleSpecial("notes")
        await reopen()
        const box = all(previews()[0], Gtk.Box, (b) => b.has_css_class("overview-window"))[0]
        const [, x, y] = box.translate_coordinates(previews()[0], 10, 10)
        // Dropped on another workspace
        const drop = (to: Gtk.Widget, what: string) => {
            const list = to.observe_controllers()
            for (let i = 0; i < list.get_n_items(); i++) {
                const c = list.get_item(i)
                if (c instanceof Gtk.DropTarget) return c.emit("drop", what as never, 1, 1)
            }
        }
        drop(previews()[1], windowNamed("test.editor").address)
        await until(() => refOf(windowNamed("test.editor").workspace) === "2")
        await dsp.moveWindow(windowNamed("test.editor").address, 1)
        await until(() => refOf(windowNamed("test.editor").workspace) === "1")
        await sleep(300)
        const before = hstate.peek().clients.length
        click(previews()[0], 1, x, y)
        ok(!popupOpen("overview").peek())
        await reopen()
        click(previews()[0], 2, x, y)
        await until(() => hstate.peek().clients.length === before - 1, "the window is still there")
        closePopup("overview")
        settings.bar.specialWorkspaces.set([])
    })

    test("every control of the overview", async () => {
        const { used } = await crawl({ root: () => (openPopup("overview"), win()), most: 60 })
        ok(used > 5, String(used))
        closePopup("overview")
    })
})
