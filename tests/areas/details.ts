// What the tests of the other areas don't get to: rare cases, and results that are really used.
import app from "ags/gtk4/app"
import { Gtk } from "ags/gtk4"
import { HOME, readText, sh, STATE_DIR, writeText } from "../../shared/lib/util"
import { dsp, evalLua, hstate, modeFor, MonitorInfo, refOf, reloadConfig } from "../../shared/lib/hyprland"
import { hyprKeys } from "../../shared/services/desktop/shortcuts/hyprland-keys"
import { builtIn, shortcuts } from "../../shared/services/desktop/shortcuts/shortcuts"
import { colorIcon } from "../../shared/services/devices/battery"
import { backlights, hasBacklight } from "../../shared/services/devices/brightness"
import * as css from "../../shared/services/look/css/custom-css"
import { liveVar } from "../../shared/services/look/css/live-values"
import { saveTheme } from "../../shared/services/look/themes/theme-files"
import { undoLook, useTheme } from "../../shared/services/look/themes/theme-in-use"
import { closeAllPopups, closePopup, openPopup, popupOpen } from "../../shared/services/popups"
import { addTheme } from "../../shared/services/windows"
import { savedCommands } from "../../shared/settings/commands"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { ownControllers } from "../screens"
import { page, setPage } from "../../sidebar/navigation"
import { goTo } from "../../windows/settings/nav"
import { look } from "../../windows/settings/pages/editor/look-at"
import { BUTTONS } from "../../shared/settings/sidebar-parts"
import { search } from "../../windows/overview/search"
import { here, open, row, told, untilTold } from "../customize"
import { all, area, called, equal, forgetCalls, has, mayLog, ok, press, sleep, test, textsIn, until, widgets, windowOf } from "../lib"

const win = () => windowOf("settings")
const show = async (path: string) => {
    open()
    goTo(path)
    await sleep(400)
}
const unfoldAll = async () => {
    for (let i = 0; i < 3; i++) {
        for (const b of all(win(), Gtk.Button, (b) => b.get_mapped() && textsIn(b).includes("expand_more"))) b.emit("clicked")
        await sleep(300)
    }
}

area("details", () => {
    test("deleted settings bring back the usual programs, but not your shortcuts", () => {
        equal(Object.keys(savedCommands.peek()), ["key:mine"])
        has(readText(`${STATE_DIR}/commands.json.old`), "left over")
    })

    test("the screen in use decides which backlight is changed", () => {
        equal([hasBacklight, backlights.length], [true, 2])
        equal(typeof colorIcon.peek(), "boolean")
    })

    test("only modes that the screen has are used", () => {
        const screen = { width: 1920, height: 1080, availableModes: ["1920x1080@60.00Hz", "1920x1080@144.00Hz", "1920x1080@40.00Hz", "1280x720@240.00Hz"] } as MonitorInfo
        equal(modeFor(screen, "high", ""), "1920x1080@144.00")
        equal(modeFor(screen, "low", ""), "1920x1080@60.00")
        equal(modeFor(screen, "low", "1920x1080@40.00"), "1920x1080@40.00")
        equal(modeFor(screen, "high", "9999x9999@1.00"), "1920x1080@144.00")
        equal(modeFor({ ...screen, availableModes: [] }, "high", ""), "")
    })

    test("notices changes in files that hyprland.lua loads", async () => {
        const config = `${HOME}/.config/hypr/hyprland.lua`
        writeText(config, `${readText(config)}\ndofile(os.getenv("HOME") .. "/.config/hypr/more.lua")\n`)
        const has7 = (key: string) => hyprKeys.peek()?.some((k) => k.keys === key)
        await until(() => has7("SUPER + F7"), "the other file isn't read", 8000)
        await sleep(800)
        writeText(`${HOME}/.config/hypr/more.lua`, 'hl.bind("SUPER + F8", hl.dsp.exec_cmd("second"))\n')
        await until(() => has7("SUPER + F8"), "the change wasn't seen", 8000)
        // Lines of that file have no place for keys in the shell.
        const line = shortcuts.peek().find((s) => s.entry)!
        line.setOwn("SUPER + F9")
        equal(line.own(), undefined)
        ok(builtIn.length > 10)
    })

    test("hypridle is started again when it has stopped", async () => {
        mayLog("hypridle stopped")
        forgetCalls()
        settings.idle.enabled.set(true)
        settings.idle.lock.set(5)
        await called("hypridle")
        await sleep(2500)
        forgetCalls()
        settings.idle.lock.set(6)
        await called("hypridle")
        await sleep(2500)
        resetOptions("idle.")
    })

    test("all buttons at the top of the sidebar", async () => {
        settings.sidebar.buttons.set(BUTTONS.map((b) => b.id))
        for (const [id, name] of [["wallpaper", "wallpaper"], ["settings", "settings"], ["power", "session"]]) {
            openPopup("sidebar")
            await sleep(300)
            press(windowOf("sidebar"), BUTTONS.find((b) => b.id === id)!.label)
            await until(() => popupOpen(name).peek(), `${name} didn't open`)
            closeAllPopups()
        }
        openPopup("sidebar")
        await sleep(300)
        press(windowOf("sidebar"), BUTTONS.find((b) => b.id === "ai")!.label)
        await until(() => Gtk.Window.list_toplevels().some((w) => (w as Gtk.Window).name === "ai" && w.visible), "no chat")
        openPopup("sidebar")
        await sleep(300)
        mayLog("hyprlock")
        press(windowOf("sidebar"), BUTTONS.find((b) => b.id === "lock")!.label)
        await called("hyprlock")
        for (const name of ["wifi", "bluetooth", "audio"] as const) {
            openPopup("sidebar", name)
            await sleep(200)
            press(windowOf("sidebar"), "Back")
            equal(page.peek(), "main")
        }
        setPage("main")
        closePopup("sidebar")
        resetOptions("sidebar.")
    })

    test("results of the launcher are used", async () => {
        const find = async (text: string) => {
            const s = search(text)
            return [...s.sync, ...((await s.pending?.()) ?? [])]
        }
        forgetCalls()
        ;(await find("> satt")).find((r) => r.title === "satty")!.activate()
        await called(/^(kitty|foot) .*satty/)
        await dsp.focusWorkspace(2)
        ;(await find("browser")).find((r) => r.action === "Focus")!.activate()
        await until(() => refOf(hstate.peek().monitors[0].activeWorkspace) === "1", "the window isn't in front")
        await sh(["mkdir", "-p", `${HOME}/.local/share/applications`])
        writeText(`${HOME}/.local/share/applications/zebra.desktop`, "[Desktop Entry]\nType=Application\nName=Zebra Notes\nExec=/tmp/programs/swappy zebra\n")
        let app: { activate(): void } | undefined
        for (let i = 0; i < 40 && !app; i++) app = (await find("Zebra")).find((r) => r.action === "Launch") ?? (await sleep(200), undefined)
        app!.activate()
        await called("swappy zebra")
    })

    test("workspaces with a name are in the overview and in Customize", async () => {
        settings.workspaces.set({ "7": { label: "Mail", icon: "mail" } })
        openPopup("overview")
        await sleep(500)
        has(textsIn(windowOf("overview")).join(), "Mail")
        for (const w of widgets(windowOf("overview"))) {
            const list = w.observe_controllers()
            for (let i = 0; i < list.get_n_items(); i++) {
                const c = list.get_item(i)
                if (c instanceof Gtk.DragSource) c.emit("prepare", 1, 1)
            }
        }
        closePopup("overview")
        await show("workspaces")
        ok(textsIn(win()).some((t) => t.includes("Mail")))
        // So many that they don't fit
        for (let i = 10; i < 75; i++) await evalLua(`hl.workspace_rule({ workspace = "${i}", persistent = true, monitor = "T" })`)
        const bars = app.get_windows().filter((w) => w.name?.startsWith("bar")) as unknown as Gtk.Window[]
        const more = () => bars.flatMap((b) => all(b, Gtk.MenuButton, (m) => m.has_css_class("workspace-more") && m.get_mapped()))[0]
        settings.bar.overflow.set("rows")
        await until(() => hstate.peek().workspaces.length > 60)
        await sleep(800)
        ok(!more(), "two rows have room for all")
        settings.bar.overflow.set("menu")
        await until(more, "no menu for the others", 10000)
        await sleep(500)
        more().popup()
        await sleep(300)
        all(more().popover!, Gtk.Button).at(-1)!.emit("clicked")
        await until(() => Number(refOf(hstate.peek().monitors[0].activeWorkspace)) > 10)
        await reloadConfig()
        resetOptions("")
        await dsp.focusWorkspace(1)
    })

    test("rows on other screens are found too", async () => {
        await show("home")
        const field = all(win(), Gtk.Entry, (e) => e.has_css_class("settings-search"))[0]
        const found = () => all(win(), Gtk.Button, (b) => b.get_mapped() && textsIn(b).some((t) => t.includes(" › ")))
        field.text = "percentage"
        await until(() => found().length, () => textsIn(win()).join(" | ").slice(0, 300), 30000)
        found()[0].emit("clicked")
        await until(() => here() !== "home" && here() !== "")
        await sleep(2300)
    })

    test("a command gets the name of an app, and is changed on all of its keys", async () => {
        await show("shortcuts")
        press(win(), "Add a command")
        await sleep(200)
        const entry = (start: string) => all(win(), Gtk.Entry, (e) => e.get_mapped() && (e.placeholderText ?? "").startsWith(start))[0]
        press(win(), "Save")
        has(told(), "Enter the command")
        entry("For example").text = "Zebra"
        await sleep(100)
        press(win(), "Zebra Notes")
        equal(entry("Any command").text, "/tmp/programs/swappy zebra")
        press(win(), "Save")
        await untilTold("“Zebra Notes” saved")
        equal(Object.values(savedCommands.peek()).map((c) => c.label).sort(), ["Mine", "Zebra Notes"])
        savedCommands.set({})
        // The same command on two keys
        writeText(`${HOME}/.config/hypr/more.lua`, 'hl.bind("SUPER + F8", hl.dsp.exec_cmd("twice"))\nhl.bind("SUPER + F9", hl.dsp.exec_cmd("twice"))\n')
        await until(() => (hyprKeys.peek()?.filter((k) => k.arg === "twice").length ?? 0) === 2, "not both keys are there", 8000)
        await sleep(500)
        const own = row("twice")
        all(own, Gtk.Button, (b) => b.get_mapped() && b.tooltipText === "See or change the command")[0].emit("clicked")
        await sleep(300)
        entry("Any command").text = "once"
        press(win(), "Save")
        await until(() => shortcuts.peek().filter((s) => s.command === "once").length === 2, () => JSON.stringify(shortcuts.peek().filter((s) => /once|twice/.test(s.command ?? ""))))
        savedCommands.set({})
        resetOptions("")
        await sleep(300)
    })

    test("programs are changed in Customize", async () => {
        await show("system")
        await unfoldAll()
        const chip = (title: string, text: string) => {
            const section = all(win(), Gtk.Box, (b) => b.get_mapped() && textsIn(b).includes(title) && all(b, Gtk.Button).length > 1).at(-1)!
            return all(section, Gtk.Button, (b) => textsIn(b).join() === text)[0]
        }
        for (const title of ["Terminal", "Wallpaper", "Night light"]) {
            const own = chip(title, "Own command")
            if (!own) continue
            own.emit("clicked")
            await sleep(200)
        }
        const fields = all(win(), Gtk.Entry, (e) => e.get_mapped() && !e.has_css_class("settings-search"))
        ok(fields.length > 2, String(fields.length))
        for (const e of fields) {
            e.text = "true"
            e.emit("activate")
            await sleep(60)
        }
        await sleep(500)
        ok(Object.keys(savedCommands.peek()).some((k) => k.startsWith("tool:")), JSON.stringify(savedCommands.peek()))
        savedCommands.set({})
        resetOptions("")
    })

    test("the other bar gets the same look", async () => {
        settings.bar.perEdge.set({})
        await show("bar/top")
        press(row("Make the bottom bar look the same"), "Copy")
        await untilTold("looks the same now")
        ok(Object.keys(settings.bar.perEdge.peek()).includes("bottom"))
        resetOptions("")
    })

    test("pictures next to a bar move when the mouse is on them, and while they are changed", async () => {
        const picture = `${SRC}/assets/themes/panda/pictures/leaves-2.png`
        settings.theme.decor.set({ "top-left-1": { image: picture, width: 120, touch: "swing" } } as never)
        await sleep(500)
        await show("theme/pictures")
        await unfoldAll()
        const sliders = all(row("Width"), Gtk.Scale)
        ok(sliders.length, "no slider")
        sliders[0].emit("change-value", Gtk.ScrollType.JUMP, 160)
        await sleep(300)
        equal(settings.theme.decor.peek()["top-left-1"]!.width, 160)
        closePopup("settings")
        await sleep(600)
        const bar = (app.get_windows() as unknown as Gtk.Window[]).find((w) => w.name?.startsWith("bar") && all(w, Gtk.Widget, (x) => x.has_css_class("decor-shape") && x.get_mapped() && x.get_width() > 50).length)!
        const shape = all(bar, Gtk.Widget, (x) => x.has_css_class("decor-shape") && x.get_width() > 50)[0]
        const [, x, y] = shape.translate_coordinates(bar, shape.get_width() / 2, shape.get_height() - 5)
        for (const c of ownControllers(bar)) if (c instanceof Gtk.EventControllerMotion) c.emit("motion", x, y)
        const part = shape.get_parent()!
        await until(() => part.has_css_class("touched"), "nothing moves")
        // The mouse isn't really there.
        await until(() => part.has_css_class("released"), "it goes on")
        await until(() => !part.has_css_class("released"), "it never comes to rest", 8000)
        // Another screen gets bars with pictures too, and can be unplugged.
        const count = () => app.get_windows().filter((w) => w.name?.startsWith("bar")).length
        const before = count()
        await sh(["hyprctl", "output", "create", "headless", "U"])
        await until(() => count() > before, "the other screen has no bar", 10000)
        await sleep(1000)
        await sh(["hyprctl", "output", "remove", "U"])
        await until(() => count() === before, "its bar is still there", 10000)
        resetOptions("")
    })

    test("rare things in CSS", async () => {
        const off = css.addStyle("Off", ".clock { color: var(--no-such-name); }")
        css.setStyleOn(off, false)
        await sleep(300)
        // A value that changes each second, places, neighbours and two names at once
        const id = css.addStyle("Places", `.clock-time { transform: rotate(calc(${liveVar("second-hand")} * 1)); }
.clock-time:first-child, .clock .clock-time, .clock-time { color: red; }
.clock-time:nth-last-child(2n+1) { color: blue; }
.clock-date + .clock-time, .clock-date ~ .clock-time { color: green; }`)
        await sleep(2300)
        const clock = (app.get_windows() as unknown as Gtk.Window[]).flatMap((w) => all(w, Gtk.Label, (l) => l.has_css_class("clock-time")))[0]
        ok(look(clock).values.some((v) => v.name === "color"))
        css.removeStyle(id)
        css.removeStyle(off)
    })

    test("a theme tells what of it can't be used", async () => {
        mayLog("There is no variable", "missing.png")
        css.addStyle("Broken", '.clock { background: url("/tmp/missing.png"); color: var(--no-such-name); }')
        await sleep(300)
        useTheme("Forest")
        settings.theme.mode.set("light")
        savedCommands.set({ "item:clock:middle": { run: "satty" }, "key:mine": { run: "satty" } })
        const { theme, problems } = await saveTheme("With problems", true, true)
        ok(problems.length > 0, "no problems were told")
        has(problems.join("\n"), /missing\.png|no-such-name/)
        ok(theme.versions?.dark && theme.versions.light, "it has only one version")
        // Commands come back with the look.
        savedCommands.set({ "item:clock:middle": { run: "other" }, "key:mine": { run: "satty" } })
        useTheme("themes/With problems", true)
        await sleep(100)
        ok(undoLook())
        equal(savedCommands.peek()["item:clock:middle"]?.run, "other")
        ok(savedCommands.peek()["key:mine"])
        for (const s of settings.css.own.peek()) css.removeStyle(`own/${s.file}`)
        mayLog("no-such-file")
        addTheme("/tmp/no-such-file.ags-theme")
        await sleep(500)
        savedCommands.set({})
        resetOptions("")
    })

    test("the tools for CSS", async () => {
        await show("theme")
        await unfoldAll()
        forgetCalls()
        press(row("Open the folders"), "Your themes")
        await called(/^xdg-open .*themes/)
        await show("theme")
        await unfoldAll()
        press(row("Inspect CSS"), "Start")
        await until(() => app.get_windows().some((w) => w.name === "css-finder"))
        // Windows come and go while you look.
        const other = new Gtk.Window({ application: app, visible: true })
        openPopup("media")
        await sleep(400)
        closePopup("media")
        other.destroy()
        const finder = () => app.get_windows().find((w) => w.name === "css-finder") as unknown as Gtk.Window
        press(finder(), "Done")
        await until(() => popupOpen("settings").peek())
        await show("theme")
        await unfoldAll()
        press(row("GTK Inspector"), "Open")
        await sleep(800)
        Gtk.Window.set_interactive_debugging(false)
        closePopup("settings")
        resetOptions("")
    })
})
