// Writing CSS: the editor with its hints, files from the web, pointing at parts of the shell, and changes from other programs.
import app from "ags/gtk4/app"
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { exists, HOME, writeText } from "../../shared/lib/util"
import { isMissing, webFilePath } from "../../shared/lib/css/web-files"
import * as css from "../../shared/services/look/css/custom-css"
import { deleteTheme } from "../../shared/services/look/themes/theme-files"
import { folderThemes, themeIn } from "../../shared/services/look/themes/theme-folders"
import { useTheme } from "../../shared/services/look/themes/theme-in-use"
import { closePopup, popupOpen } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { goTo } from "../../windows/settings/nav"
import { hintsFor } from "../../windows/settings/pages/editor/hints"
import { byRule, look, partAt } from "../../windows/settings/pages/editor/look-at"
import { addStyleTo, changeMainStyle, saveCurrent } from "../../windows/settings/pages/theme/own-themes"
import { choose, front, here, open, pickFor, row, told, untilTold } from "../customize"
import { all, area, button, equal, has, mayLog, ok, press, sleep, test, textsIn, until, windowOf } from "../lib"

const WEB = "http://127.0.0.1:11434"
const win = () => windowOf("settings")
const editor = () => until(() => all(win(), Gtk.TextView, (v) => v.get_mapped() && v.has_css_class("css-editor"))[0], "no editor")
const ownFiles = () => settings.css.own.peek().map((s) => s.file)
const show = async (path: string) => {
    open()
    goTo(path)
    await sleep(350)
}
const type = (view: Gtk.TextView, text: string) => {
    for (const letter of text) view.buffer.insert_at_cursor(letter, -1)
}

area("styles", () => {
    test("hints for what GTK says nothing about", () => {
        for (const [text, hint] of [
            [".clock { animation: x 1s infinite; } @keyframes x { to { color: red; } }", "never ends"],
            [".clock { filter: blur(3px); }", "blur() can slow"],
            ["* { transition: all 1s; }", "everything at once"],
            [":hover { color: red; }", "no name in front"],
            [".clokc { color: red; }", "typos"],
            ["div { color: red; }", "doesn't know these names"],
            [".clock { animation: nothing 1s; }", "Add @keyframes"],
            [".clock { color: @nothing_here; }", "they don't exist"],
            [".clock { border: 1px red; }", "kind of line"],
            [".clock {} /* open", "didn't close a comment"],
            ["// hello\n.clock {}", "can't write comments"],
            [".clock { content: “a”; }", "curly quotes"],
        ]) has(hintsFor(text).join(), hint)
        equal(hintsFor(".clock { color: red; border: 1px solid red; }"), [])
    })

    test("a style is written, and seen at once", async () => {
        await show("theme/all")
        const entry = all(win(), Gtk.Entry, (e) => e.get_mapped() && (e.placeholderText ?? "").startsWith("New style"))[0]
        press(win(), "Add")
        entry.text = "My/clock"
        entry.emit("activate")
        await until(() => here() === "theme/own/My-clock.css")
        const view = await editor()
        type(view, ".clock { color: red;")
        await until(() => css.styleText("own/My-clock.css").includes("red"))
        await until(() => css.problems.peek()["own/My-clock.css"]?.length, "no problem was found")
        view.buffer.text = ".clock { color: red; }"
        await until(() => css.stylesInUse().some((s) => s.css.includes("color: red")))
        await until(() => !css.problems.peek()["own/My-clock.css"])
        equal(css.changesLockClock.peek(), false)
        view.buffer.text = ".lock-time { color: red; }"
        await until(() => css.changesLockClock.peek())
    })

    test("names from the list are added at the right place", async () => {
        const view = await editor()
        view.buffer.text = "/* 🎉 */ .clock { color: red; }"
        await sleep(100)
        for (const b of all(win(), Gtk.Button, (b) => b.get_mapped() && textsIn(b).includes("expand_more"))) b.emit("clicked")
        await sleep(500)
        const entries = all(win(), Gtk.Button, (b) => b.has_css_class("css-entry"))
        ok(entries.length > 20, String(entries.length))
        const code = (start: string) => entries.find((b) => all(b, Gtk.Label)[0].label.startsWith(start))!
        view.buffer.place_cursor(view.buffer.get_iter_at_offset(20))
        code(":hover").emit("clicked")
        has(view.buffer.text, ".clock:hover {")
        view.buffer.text = ""
        view.buffer.place_cursor(view.buffer.get_start_iter())
        code(":hover").emit("clicked")
        has(told(), "Click a name first")
        code(".").emit("clicked")
        has(view.buffer.text, / \{\n {4}\n\}\n$/)
        code("var(").emit("clicked")
        has(view.buffer.text, /\{\n {4}var\(/)
        view.buffer.text = ".clock { color: red; }"
        await sleep(500)
    })

    test("other programs can edit, add and remove styles", async () => {
        const view = await editor()
        writeText(`${css.STYLE_DIR}/My-clock.css`, ".clock { color: blue; }")
        writeText(`${css.STYLE_DIR}/Other.css`, ".clock { color: green; }")
        await until(() => view.buffer.text.includes("blue"), "the editor still has the old text")
        ok(ownFiles().includes("Other.css"))
        GLib.unlink(`${css.STYLE_DIR}/Other.css`)
        await until(() => !ownFiles().includes("Other.css"))
        ok(css.isEditable("own/My-clock.css") && !css.isEditable("theme/panda"))
        settings.css.enabled.set(false)
        await sleep(100)
        has(textsIn(win()).join(), "custom CSS is turned off")
        settings.css.enabled.set(true)
        css.setStyleOn("own/My-clock.css", false)
        await sleep(100)
        has(textsIn(win()).join(), "it is turned off")
        css.setStyleOn("own/My-clock.css", true)
    })

    test("files from the web are only downloaded after you say so", async () => {
        const id = "own/My-clock.css"
        goTo("theme/all")
        await sleep(200)
        css.setStyleText(id, `@import url("${WEB}/moved.css"); .clock { background: url("${WEB}/a.png"); } .b { background: url("${WEB}/gone.gif"); }`, false)
        await until(() => front() !== win(), "nothing was asked")
        const question = () => textsIn(front()).join("\n")
        for (const part of ["Download 3 files for “My-clock”?", `${WEB}/a.png`, "not encrypted", "From 127.0.0.1:11434."]) has(question(), part)
        ok(isMissing(`${WEB}/a.png`))
        press(front(), "Not now")
        await sleep(400)
        equal(front(), win())
        goTo(`theme/${id}`)
        await sleep(300)
        press(row("You haven't downloaded all files yet"), "Show files")
        await until(() => front() !== win())
        press(front(), "Download")
        await until(() => !isMissing(`${WEB}/a.png`))
        // The one that leads to another website asks again.
        await until(() => question().includes("sends you there"), () => question())
        has(question(), "localhost:11434/a.css")
        press(front(), "Download")
        await until(() => css.stylesInUse().some((s) => s.css.includes(webFilePath(`${WEB}/a.png`))), "the picture isn't in use")
        await until(() => textsIn(win()).join("\n").includes("Not downloaded: "), () => textsIn(win()).filter((t) => /^(Picture|Style) from/.test(t)).join(" | "))
        has(textsIn(win()).join("\n"), /Picture from 127\.0\.0\.1:11434\. \d+ KB on this PC/)
        press(win(), "Download again")
        await untilTold("Downloaded again")
        press(win(), "Delete from this PC")
        await sleep(300)
        equal(front(), win())
        // What no style needs anymore
        css.setStyleText(id, ".clock { color: red; }", false)
        await until(() => css.unusedWebFiles.peek().names.length > 0)
        await sleep(200)
        press(row("Files that you no longer use"), "Delete")
        await untilTold("deleted")
        equal(css.unusedWebFiles.peek().names, [])
        // While the window is closed, it only tells about it.
        closePopup("settings")
        css.setStyleText(id, `.clock { background: url("${WEB}/b.png"); }`, false)
        await sleep(600)
        ok(isMissing(`${WEB}/b.png`))
        css.setStyleText(id, ".clock { color: red; }", false)
        await sleep(300)
    })

    test("a style can bring pictures and fonts of yours", async () => {
        const id = "own/My-clock.css"
        writeText("/tmp/bad.ttf", "nothing")
        css.setStyleText(id, `@font-face { font-family: "Bad"; src: url("/tmp/bad.ttf"); } .clock { font-family: "Bad"; transition: 200ms; }`, false)
        await until(() => css.problems.peek()[id]?.some((p) => p.includes("font")), () => `no problem, only ${JSON.stringify(css.problems.peek())}`)
        GLib.file_set_contents("/tmp/good.ttf", GLib.file_get_contents(GLib.spawn_command_line_sync("fc-match -f %{file} monospace")[1] ? new TextDecoder().decode(GLib.spawn_command_line_sync("fc-match -f %{file} monospace")[1]!) : "")[1])
        css.setStyleText(id, `@font-face { font-family: "Another name"; src: url("/tmp/good.ttf"); } .clock { font-family: "Another name"; }`, false)
        await until(() => css.problems.peek()[id]?.some((p) => p.includes("isn't called")))
        css.setStyleText(id, `.clock { transform: rotate(99999999deg); }`, false)
        await until(() => css.problems.peek()[id]?.some((p) => p.includes("turns too far")))
        css.setStyleText(id, ".clock { color: red; }", false)
        await sleep(200)
    })

    test("styles of a theme have its pictures", async () => {
        // An address alone isn't a style yet.
        mayLog("Expected a valid selector")
        open()
        await saveCurrent("Mine", false, false)
        const id = (await addStyleTo("themes/Mine", "Part"))!
        await show(`theme/${id}`)
        const view = await editor()
        press(win(), "Pictures of this theme")
        await sleep(300)
        press(win(), "Add a picture…")
        await pickFor(`${SRC}/assets/themes/panda/pictures/leaves-2.png`)
        await until(() => css.styleText(id).includes('url("../pictures/leaves-2.png")') || view.buffer.text.includes("leaves-2"), () => `no picture in “${css.styleText(id)}”`)
        await sleep(400)
        press(win(), "leaves-2.png")
        await sleep(500)
        // The same with a main style, which is one folder higher
        await changeMainStyle("themes/Mine")
        await sleep(300)
        press(win(), "Pictures of this theme")
        await sleep(300)
        press(win(), "leaves-2.png")
        await until(() => css.styleText("theme/themes/Mine/style.css").includes('url("pictures/leaves-2.png")'))
        // One that comes with the shell can only be looked at.
        await show("theme/theme/panda")
        equal((await editor()).editable, false)
        press(win(), "Make my own version")
        await until(() => here() === "theme/theme/changes/panda/style.css")
        await deleteTheme(themeIn("changes/panda")!)
        useTheme("themes/Mine")
        await deleteTheme(folderThemes.peek()[0])
        resetOptions("")
    })

    test("a part of the shell is found by pointing at it", async () => {
        const bars = app.get_windows().filter((w) => w.name?.startsWith("bar") && w.visible) as unknown as Gtk.Window[]
        const clockIn = (w: Gtk.Window) => all(w, Gtk.Label, (l) => l.has_css_class("clock-time") && l.get_mapped())[0]
        const bar = bars.find(clockIn)!
        const clock = clockIn(bar)
        const part = partAt(clock)!
        has(part.names.map((n) => n.code).join(), ".clock-time")
        const { values } = look(clock)
        ok(values.length && byRule(values).every((r) => r.values.length))
        equal(partAt(new Gtk.Label()), null)

        // GTK tells about a window that is gone while memory is cleaned up.
        mayLog("sweeping phase")
        await show("theme/own/My-clock.css")
        await editor()
        press(win(), "Inspect CSS")
        await until(() => !popupOpen("settings").peek())
        await sleep(300)
        const card = () => app.get_windows().find((w) => w.name === "css-finder") as unknown as Gtk.Window | undefined
        ok(card(), "no card")
        const pointAt = (w: Gtk.Widget) => {
            const surface = bar.get_surface()!
            const [, x, y] = w.translate_coordinates(bar, w.get_width() / 2, w.get_height() / 2)
            const [left, top] = bar.get_surface_transform()
            const list = bar.observe_controllers()
            for (let i = 0; i < list.get_n_items(); i++) {
                const c = list.get_item(i)
                if (!(c instanceof Gtk.EventControllerMotion)) continue
                Object.assign(c, { get_current_event: () => ({ get_surface: () => surface, get_position: () => [true, x + left, y + top] }) })
                c.emit("motion", x, y)
            }
        }
        const rightClick = () => {
            const list = bar.observe_controllers()
            for (let i = 0; i < list.get_n_items(); i++) {
                const c = list.get_item(i)
                if (c instanceof Gtk.GestureClick && c.button === 3) c.emit("pressed", 1, 1, 1)
            }
        }
        pointAt(clock)
        await sleep(300)
        ok(clock.has_css_class("css-found") || all(bar, Gtk.Widget, (w) => w.has_css_class("css-found")).length, "nothing is marked")
        has(textsIn(card()!).join("\n"), "clock")
        rightClick()
        await sleep(200)
        press(card()!, "Keep looking")
        await sleep(300)
        pointAt(all(bar, Gtk.Button, (b) => b.get_mapped())[0])
        pointAt(clock)
        rightClick()
        await sleep(200)
        const name = all(card()!, Gtk.Button, (b) => b.has_css_class("css-entry"))[0]
        const code = textsIn(name)[0]
        name.emit("clicked")
        await until(() => popupOpen("settings").peek() && !card())
        await until(() => css.styleText("own/My-clock.css").includes(`${code} {`), () => css.styleText("own/My-clock.css"))
        await sleep(600)
        press(win(), "Inspect CSS")
        await sleep(400)
        press(card()!, "Done")
        await until(() => popupOpen("settings").peek() && !card())
        equal(all(bar, Gtk.Widget, (w) => w.has_css_class("css-found")), [])
    })

    test("styles are switched off and on, and removed", async () => {
        for (const s of settings.css.own.peek()) if (s.file !== "My-clock.css") css.removeStyle(`own/${s.file}`)
        await show("theme/all")
        const style = row("My-clock")
        all(style, Gtk.Switch)[0].active = false
        equal(settings.css.own.peek().map((s) => s.on), [false])
        all(style, Gtk.Switch)[0].active = true
        press(style, "Copy to another place")
        await choose("Cancel")
        press(style, "Move to trash")
        await untilTold("is in the trash")
        equal(ownFiles(), [])
        ok(!exists(`${css.STYLE_DIR}/My-clock.css`) && exists(HOME))
        ok(button(win(), "Add"))
        closePopup("settings")
        resetOptions("")
    })
})
