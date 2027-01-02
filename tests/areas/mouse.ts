// Everything that follows the mouse or waits for a key: recording shortcuts, pointing at parts, pictures next to the bars, sizes and menus.
import app from "ags/gtk4/app"
import { Gdk, Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import { dsp, hstate } from "../../shared/lib/hyprland"
import * as css from "../../shared/services/look/css/custom-css"
import { decorCss, play, setPointed } from "../../shared/services/look/decor"
import { closePopup, openPopup, popupOpen } from "../../shared/services/popups"
import { hasBar } from "../../shared/settings/bar"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { handleCommand } from "../../commands"
import { goTo } from "../../windows/settings/nav"
import { look } from "../../windows/settings/pages/editor/look-at"
import { findFromSettings } from "../../windows/settings/pages/editor/Finder"
import { front, open, told } from "../customize"
import { all, area, called, calls, equal, forgetCalls, has, mayLog, ok, press, sleep, test, textsIn, until, windowOf, withHyprland } from "../lib"
import { click, drag, ownControllers } from "../screens"

const win = () => windowOf("settings")
const bars = () => (app.get_windows() as unknown as Gtk.Window[]).filter((w) => w.name?.startsWith("bar") && w.visible)
const LEAVES = `${SRC}/assets/themes/panda/pictures/leaves-2.png`

area("mouse", () => {
    test("recording keys can be changed in the middle", async () => {
        open()
        goTo("shortcuts")
        await sleep(600)
        const key = (keyval: number, code: number, state = 0) =>
            ownControllers(win()).some((c) => c instanceof Gtk.EventControllerKey && c.propagationPhase === Gtk.PropagationPhase.CAPTURE && c.emit("key-pressed", keyval, code, state as Gdk.ModifierType))
        const recorders = () => all(front(), Gtk.Button, (b) => b.get_mapped() && !!b.tooltipText?.startsWith("Click here, then press"))
        const recording = () => recorders().filter((b) => b.has_css_class("active")).length
        const begin = async (i = 0) => {
            recorders()[i].emit("clicked")
            await sleep(150)
        }
        // The same button again, another one, and another page
        await begin()
        equal(recording(), 1)
        await begin()
        equal(recording(), 0)
        await begin()
        await begin(1)
        equal(recording(), 1)
        ok(recorders()[1].has_css_class("active"))
        // A key that is only held waits for the next one.
        ok(key(Gdk.KEY_Super_L, 133) && recording() === 1)
        ok(key(Gdk.KEY_Escape, 9) && recording() === 0)
        await begin()
        key(Gdk.KEY_space, 65)
        await sleep(100)
        has(textsIn(front()).join("\n"), /couldn't use “space” in your programs/i)
        // Programs need this one.
        await begin()
        key(Gdk.KEY_Delete, 119)
        await sleep(300)
        has(textsIn(front()).join("\n"), "it stops working in your programs")
        // What it has already
        const same = recorders().findIndex((b) => textsIn(b).join() === "Super + T")
        ok(same >= 0, recorders().map((b) => textsIn(b).join()).join(" | "))
        await begin(same)
        key(Gdk.KEY_t, 28, Gdk.ModifierType.SUPER_MASK)
        await until(() => told().includes("is already set"), told)
        // Closed while it waits
        await begin()
        closePopup("settings")
        await sleep(300)
        equal(recording(), 0)
        ok(!key(Gdk.KEY_x, 53))
    })

    test("parts are found in every window, but not those that ask about your safety", async () => {
        mayLog("sweeping phase")
        /** Moves the mouse there in the way that Wayland tells about it */
        const pointAt = async (root: Gtk.Window | Gtk.Popover, w: Gtk.Widget, [dx, dy] = [w.get_width() / 2, w.get_height() / 2]) => {
            const [, x, y] = w.translate_coordinates(root, dx, dy)
            const [left, top] = root.get_surface_transform()
            for (const c of ownControllers(root)) {
                if (!(c instanceof Gtk.EventControllerMotion)) continue
                Object.assign(c, { get_current_event: () => ({ get_surface: () => root.get_surface(), get_position: () => [true, x + left, y + top] }) })
                c.emit("motion", x, y)
            }
            await sleep(150)
        }
        const rightClick = async (root: Gtk.Widget) => {
            for (const c of ownControllers(root)) if (c instanceof Gtk.GestureClick && c.button === 3) c.emit("pressed", 1, 1, 1)
            await sleep(200)
        }
        const card = () => app.get_windows().find((w) => w.name === "css-finder") as unknown as Gtk.Window & { anchor: number }
        const marked = (root: Gtk.Widget) => all(root, Gtk.Widget, (w) => w.has_css_class("css-found")).length
        const part = { image: LEAVES, width: 120 }
        settings.theme.decor.set({ "top-left-1": part, "bottom-left-1": part })
        open()
        await sleep(500)
        findFromSettings((code) => code)
        await sleep(600)
        const bar = bars().find((b) => all(b, Gtk.Widget, (x) => x.has_css_class("decor-shape") && x.get_width() > 50).length)!
        await rightClick(bar)
        ok(!textsIn(card()).includes("Click a name to use it"), "nothing is under the mouse yet")
        await pointAt(bar, all(bar, Gtk.Widget, (x) => x.has_css_class("decor-shape") && x.get_width() > 50)[0], [60, 20])
        has(textsIn(card()).join("\n"), "part-1")

        openPopup("sidebar")
        await sleep(500)
        const sidebar = windowOf("sidebar") as Gtk.Window
        await pointAt(sidebar, all(sidebar, Gtk.Button, (b) => b.get_mapped())[0])
        ok(marked(sidebar) === 1 && !marked(bar))
        await rightClick(sidebar)
        ok(textsIn(card()).includes("Click a name to use it"))
        press(card(), "Keep looking")
        closePopup("sidebar")
        // The card goes to the other side of a wide window.
        openPopup("settings")
        await sleep(600)
        const settingsWindow = win() as Gtk.Window
        const places = new Set<number>()
        for (const share of [0.1, 0.9, 0.5]) {
            await pointAt(settingsWindow, settingsWindow.get_child()!, [settingsWindow.get_width() * share, settingsWindow.get_height() / 2])
            places.add(card().anchor)
        }
        // A question can't be changed.
        const box = all(settingsWindow, Gtk.Box, (b) => b.get_mapped() && b.get_width() > 100 && b.get_height() > 20)[3]
        box.add_css_class("question")
        await pointAt(settingsWindow, box)
        const said = textsIn(card()).join("\n")
        box.remove_css_class("question")
        has(said, "asks about your safety")
        await rightClick(settingsWindow)
        ok(!textsIn(card()).includes("Click a name to use it"))
        closePopup("settings")
        // In the menu of an icon in the tray
        const icon = bars().flatMap((b) => all(b, Gtk.Box, (w) => w.has_css_class("tray-item") && w.get_mapped()))[0]
        await pointAt(icon.get_root() as Gtk.Window, icon)
        click(icon, 3)
        await sleep(900)
        const menu = all(icon, Gtk.PopoverMenu)[0]
        await pointAt(menu, menu.get_child()!, [5, 5])
        await rightClick(menu)
        ok(!menu.visible, "the menu would take the first click")
        press(card(), "Done")
        await until(() => !card(), "the card stays")
        equal(bars().reduce((n, b) => n + marked(b), 0), 0)
        closePopup("settings")
        resetOptions("")
        await sleep(300)
    })

    test("places in a style are compared with the widget", async () => {
        const list = new Gtk.Box({ cssClasses: ["zz"] })
        const items = ["a", "b", "c", "d", "e"].map((name) => new Gtk.Label({ name }))
        items.forEach((w) => list.append(w))
        // Hidden ones don't count.
        list.insert_child_after(new Gtk.Label({ visible: false }), items[0])
        const only = new Gtk.Box({ cssClasses: ["zz"] })
        const one = new Gtk.Label()
        only.append(one)
        const expected: Record<string, string> = {
            ":first-child": "a", ":last-child": "e", ":nth-child(2)": "b", ":nth-child(odd)": "ace", ":nth-child(even)": "bd", ":nth-child(2n + 1)": "ace", ":nth-child(-n+2)": "ab", ":nth-child(n+4)": "de",
            ":nth-child(+3n)": "c", ":nth-last-child(1)": "e", ":nth-last-child(2n)": "bd", ":only-child": "", ":not(:first-child)": "bcde", ":nth-child(-2n+3)": "ac",
        }
        const id = css.addStyle("Places")
        const use = async (selector: string) => {
            css.setStyleText(id, `${selector} { opacity: 0.5; }`, false)
            await until(() => css.stylesInUse().some((s) => s.css.includes(`${selector} {`)), selector)
        }
        const rulesFor = (w: Gtk.Widget) => look(w).values.filter((v) => v.name === "opacity").map((v) => v.from)
        for (const [place, which] of Object.entries(expected)) {
            await use(`.zz > label${place}`)
            equal(items.filter((w) => rulesFor(w).length).map((w) => w.name).join(""), which, place)
            equal(rulesFor(one).length, [":nth-child(2)", ":nth-child(even)", ":nth-child(n+4)", ":nth-child(+3n)", ":nth-last-child(2n)", ":not(:first-child)"].includes(place) ? 0 : 1, `alone ${place}`)
        }
        await use("box:root")
        equal([rulesFor(list).length, rulesFor(one).length], [1, 0])
        css.removeStyle(id)
    })

    test("pictures next to the bars do what was picked", async () => {
        const effects = [["away", "hide"], ["grow", "half"], ["glow", "stay"], ["swing", "stay"]] as const
        settings.theme.decor.set(Object.fromEntries(effects.flatMap(([mouse, windows], i) => ["top", "bottom"].map((edge) => [`${edge}-left-${i + 1}`, { image: LEAVES, width: 100, mouse, windows }]))))
        const now = decorCss()
        for (const text of ["scale(1.25)", "brightness(1.3)", "decor-swing-top-left", "decor-swing-bottom-right", ".decor.bottom.over-windows"]) has(now, text)
        settings.theme.decor.set({ "top-left-1": { image: "/no/such.png" }, "top-left-2": { image: LEAVES, hidden: true } } as never)
        ok(decorCss().includes("min-width: 0") && !decorCss().includes("such.png"))

        const edge = hasBar("top").peek() ? "top" : "bottom"
        const key = `${edge}-left-1`
        settings.theme.decor.set({ [key]: { image: LEAVES, width: 120, mouse: "grow", windows: "hide" } } as never)
        await sleep(900)
        const bar = bars().find((b) => all(b, Gtk.Widget, (x) => x.has_css_class("decor-shape") && x.get_width() > 50).length)!
        const shape = all(bar, Gtk.Widget, (x) => x.has_css_class("decor-shape") && x.get_width() > 50)[0]
        const part = shape.get_parent()!
        const decor = all(bar, Gtk.Widget, (x) => x.has_css_class("decor"))[0]
        const is = (w: Gtk.Widget, name: string, wanted = true) => until(() => w.has_css_class(name) === wanted, `${name} ${wanted ? "never came" : "stayed"}`, 9000)
        const [, x, y] = shape.translate_coordinates(bar, shape.get_width() - 10, edge === "top" ? shape.get_height() - 5 : 5)
        const move = (at: [number, number]) => ownControllers(bar).forEach((c) => c instanceof Gtk.EventControllerMotion && c.emit("motion", ...at))
        const mouse = { x, y }
        // Without windows, so that they aren't behind the bar
        const was = hstate.peek().monitors[0].activeWorkspace.name
        await dsp.focusWorkspace(8)
        await sleep(1800)
        const layer = { x: 0, y: 0, w: bar.get_width(), h: bar.get_height(), namespace: "ags-bar" }
        await withHyprland({ "j/cursorpos": mouse, "j/layers": { T: { levels: { 2: [layer] } } } }, async () => {
            // Over the bar itself it does nothing.
            move([10, edge === "top" ? 3 : bar.get_height() - 3])
            await sleep(100)
            ok(!part.has_css_class("touched"))
            move([x, y])
            await is(part, "touched")
            ok(part.has_css_class("from-right"))
            move([x, y])
            await sleep(900)
            ok(part.has_css_class("touched"), "it goes on while the mouse is still there")
            Object.assign(mouse, { x: -500, y: -500 })
            await is(part, "released")
            // Again before it came to rest, now from the left
            move([x - shape.get_width() + 20, y])
            await is(part, "from-left")
            await is(part, "touched", false)

            // Customize shows what was picked, and which one you point at.
            open()
            await sleep(400)
            setPointed(key)
            ok(shape.has_css_class("pointed"))
            play(key, "size")
            play("other-left-1", "mouse")
            play(key, "windows")
            await is(decor, "over-windows")
            await is(decor, "over-windows", false)
            play(key, "mouse")
            await is(part, "touched")
            await is(part, "touched", false)
            // The window doesn't get the mouse below Customize, so the shell asks where it is.
            Object.assign(mouse, { x, y })
            await is(part, "touched")
            Object.assign(mouse, { x: -500, y: -500 })
            await is(part, "touched", false)
            setPointed("")
            ok(!shape.has_css_class("pointed"))
            closePopup("settings")

            // Another workspace shakes them.
            await dsp.focusWorkspace(9)
            await is(decor, "shaken")
            await is(decor, "shaken", false)
            await dsp.focusWorkspace(was)
        })
        resetOptions("")
        await sleep(300)
        ok(!decor.visible)
    }, 90)

    test("the chat gets another size at every edge, and never leaves the screen", async () => {
        await handleCommand(["ai"])
        const chat = () => (app.get_windows() as unknown as Gtk.Window[]).find((w) => w.name === "ai")!
        await until(() => chat()?.visible)
        await sleep(500)
        const now = () => ({ ...settings.ai.panel.peek() }) as { x: number; y: number; width: number; height: number; docked: boolean }
        const handles = all(chat(), Gtk.Box, (b) => b.has_css_class("ai-resize-handle"))
        // In the order of the window: n, s, w, e and the corners
        for (const handle of handles) {
            const before = now()
            await drag(handle, [3, 3], [-4000, -4000])
            await drag(handle, [3, 3], [4000, 4000])
            const { x, y, width, height } = now()
            ok(x >= 0 && y >= 0 && width >= 400 && height >= 420, JSON.stringify(now()))
            ok(x + width <= chat().get_width() && y + height <= chat().get_height(), JSON.stringify([now(), chat().get_width(), chat().get_height()]))
            settings.ai.panel.set(before)
        }
        press(chat(), "Dock to the left")
        await sleep(300)
        const visible = handles.filter((h) => h.visible)
        equal(visible.length, 1)
        const { x, width } = now()
        await drag(visible[0], [3, 3], [width < 600 ? 80 : -80, 0])
        ok(now().width !== width && now().x === x && now().docked, JSON.stringify(now()))
        // A drag that ends elsewhere, and a mouse that only passes by
        for (const c of ownControllers(visible[0])) {
            if (c instanceof Gtk.GestureDrag) c.emit("drag-update", 5, 5), c.emit("cancel", null as never)
            if (c instanceof Gtk.EventControllerMotion) c.emit("enter", 1, 1), c.emit("leave")
        }
        press(chat(), "Undock (float)")
        await handleCommand(["ai"])
        resetOptions("")
    })

    test("icons in the tray without a menu, or with nothing else", async () => {
        const items = () => bars().flatMap((b) => all(b, Gtk.Box, (w) => w.has_css_class("tray-item") && w.get_mapped()))
        const before = items().length
        const running = ["menu", "plain"].map((kind) => Gio.Subprocess.new(["/venv/bin/python", `${SRC}/tests/pc/tray.py`, kind], Gio.SubprocessFlags.NONE))
        await until(() => items().length === before + 2, () => `only ${items().length}`, 8000)
        await sleep(500)
        const withMenu = () => items().filter((i) => all(i, Gtk.PopoverMenu).length).length
        const opened = withMenu()
        forgetCalls()
        for (const item of items()) click(item, 1)
        await called("tray about to show")
        await sleep(300)
        equal(withMenu(), opened + 1, "the one that is only a menu opens it")
        equal(calls().filter((c) => c === "tray activate").length, before + 1)
        for (const item of items()) click(item, 3), click(item, 3)
        await sleep(300)
        equal(withMenu(), before + 1)
        for (const item of items()) for (const menu of all(item, Gtk.PopoverMenu)) menu.popdown()
        running.forEach((r) => r.force_exit())
        await until(() => items().length === before, "the icons stayed")
    })
})
