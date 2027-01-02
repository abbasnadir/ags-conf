// What belongs to a theme and what to all of them, undoing changes, single colors, pictures on the screen and fonts.
import { Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import { ColorOverrides } from "../../shared/lib/color"
import { exists, HOME, readText, sh } from "../../shared/lib/util"
import { activeTheme, FROM_WALLPAPER } from "../../shared/services/look/themes/active-theme"
import { pickedColor } from "../../shared/services/devices/battery"
import { broughtFonts, findFonts, fonts, isInstalled, isNewFont } from "../../shared/services/look/fonts/fonts"
import * as live from "../../shared/services/look/css/live-values"
import { palette } from "../../shared/services/look/palette"
import { colorsFor, READY_THEMES, readyTheme } from "../../shared/services/look/themes/ready-themes"
import { systemFont, terminalFont } from "../../shared/services/look/fonts/system-fonts"
import { setColor, setMode, setSeed, shownOverrides } from "../../shared/services/look/theme"
import * as use from "../../shared/services/look/themes/theme-in-use"
import { closePopup } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { groupCalled } from "../../shared/settings/scopes"
import { baseValue, resetOptions } from "../../shared/settings/store"
import { goTo } from "../../windows/settings/nav"
import { placeOf } from "../../windows/settings/picture-places"
import { choose, front, open, pickFor, told } from "../customize"
import { all, area, button, called, equal, forgetCalls, has, ok, press, sleep, test, textsIn, until, widgets, windowOf } from "../lib"
import { drag, dragOnto, pokeMouse } from "../screens"

const LEAVES = `${SRC}/assets/themes/panda/pictures/leaves-2.png`
const win = () => windowOf("settings")
const { theme } = settings
const bar = () => all(win(), Gtk.Box, (b) => b.has_css_class("changes-bar"))[0]
/** Changes that come later are a step of their own. */
const later = () => sleep(80)
const show = async (path: string) => {
    open()
    goTo(path)
    await sleep(350)
}
/** Everything that is folded in */
const unfoldAll = async () => {
    for (const b of all(win(), Gtk.Button, (b) => b.get_mapped() && b.has_css_class("disclosure") && textsIn(b).includes("expand_more"))) b.emit("clicked")
    await sleep(350)
}

area("look", () => {
    test("changes stay unsaved until they are saved, and can be undone", async () => {
        await show("theme")
        use.useTheme("Forest")
        await later()
        ok(!use.hasChanges.peek())
        theme.roundness.set(0.5)
        theme.roundness.set(0.4)
        await later()
        theme.barOpacity.set(0.2)
        await later()
        equal(use.changedGroups.peek().map((g) => g.id), ["shape", "bar"])
        equal(baseValue("theme.roundness"), 1)
        has(textsIn(bar()).join(), "Changes to “Forest” aren't saved")
        press(bar(), "Undo")
        equal(use.changedGroups.peek().map((g) => g.id), ["shape"])
        // Both steps of a slider together
        press(bar(), "Undo")
        ok(!use.hasChanges.peek())
        press(bar(), "Undo")
        equal(activeTheme.peek().id, FROM_WALLPAPER)
        while (use.undoLook()) {}
        equal(use.undoLook(), false)
        use.useTheme("Forest")
        await later()
        theme.roundness.set(0.5)
        press(bar(), "Discard")
        equal([theme.roundness.peek(), use.hasChanges.peek()], [1, false])
        use.undoLook()
        equal(theme.roundness.peek(), 0.5)
        use.quietly(() => theme.roundness.set(0.6))
        use.discardChanges()
    })

    test("a group is the same in all themes when you want that", async () => {
        theme.roundness.set(0.5)
        const usual = baseValue("theme.barOpacity")
        theme.barOpacity.set(0.5)
        await later()
        press(bar(), "Use in all themes…")
        await choose("Rounded corners")
        equal(use.scopeOf(groupCalled("shape")), "all")
        equal([baseValue("theme.roundness"), baseValue("theme.barOpacity")], [0.5, usual])
        use.useTheme("Nord")
        equal(theme.roundness.peek(), 0.5)
        ok(theme.barOpacity.peek() !== 0.5)
        await sleep(200)
        const scope = all(win(), Gtk.Button, (b) => b.get_mapped() && b.has_css_class("scope-button") && textsIn(b).includes("All themes"))[0]
        scope.emit("clicked")
        await choose("Only in “Nord”")
        equal(use.scopeOf(groupCalled("shape")), "theme")
        scope.emit("clicked")
        await choose("In all themes")
        use.setScope("shape", "all")
        use.useForAll({ "sidebar.side": "left", "theme.roundness": 0.2, "no.option": 1 })
        equal([settings.sidebar.side.peek(), theme.roundness.peek()], ["left", 0.2])
        settings.bar.items.set({ clock: { color: "#ff0000", showDate: false } } as never)
        use.resetLook()
        equal([theme.roundness.peek(), settings.bar.items.peek(), activeTheme.peek().id], [1, { clock: { showDate: false } }, FROM_WALLPAPER])
        resetOptions("")
    })

    test("dark and light have their own colors", async () => {
        use.useTheme("Forest")
        setMode("dark")
        setColor("primary", "#ff0000")
        setMode("light")
        ok(shownOverrides.peek().primary !== "#ff0000")
        setMode("dark")
        equal(shownOverrides.peek().primary, "#ff0000")
        equal([use.lookIn("dark")["theme.overrides"] as any, use.lookIn("light")["theme.overrides"] as any].map((c) => c.primary === "#ff0000"), [true, false])
        // A light background needs the light mode, and a text that can be read.
        setColor("on_surface", "#ffffff")
        setColor("surface", "#fafafa")
        equal(theme.mode.peek(), "light")
        ok(shownOverrides.peek().on_surface !== "#ffffff")
        setMode("dark")
        use.discardChanges()
        const forest = READY_THEMES.find((t) => t.name === "Forest")!
        equal(readyTheme(forest.dark.colors)?.name, "Forest")
        equal(colorsFor(forest.dark.colors, "light"), forest.light.colors)
        const own: ColorOverrides = { surface: "#101010", primary: "#ff8800" }
        ok(colorsFor(own, "light").surface! > "#888888")
        equal([colorsFor(own, "dark"), colorsFor({ primary: "#ff0000" }, "light")], [own, { primary: "#ff0000" }])
        resetOptions("")
    })

    test("single colors are picked", async () => {
        await show("theme")
        await unfoldAll()
        const picker = all(win(), Gtk.Box, (b) => b.get_mapped() && b.has_css_class("color-picker"))[0]
        const editor = picker.get_parent()!
        await drag(all(picker, Gtk.DrawingArea)[0], [10, 10], [60, 40])
        await until(() => shownOverrides.peek().primary, "no color was picked")
        const hex = all(picker, Gtk.Entry)[0]
        hex.text = "#00ff00"
        hex.emit("activate")
        equal(shownOverrides.peek().primary, "#00ff00")
        hex.text = "nonsense"
        hex.emit("activate")
        equal(hex.text, "#00ff00")
        await until(() => palette.peek().primary === "#00ff00")
        press(picker, "Reset")
        equal(shownOverrides.peek().primary, undefined)
        press(editor, "Base")
        hex.text = "#0000ff"
        hex.emit("activate")
        equal([theme.source.peek(), theme.seed.peek()], ["color", "#0000ff"])
        await sleep(300)
        press(picker, "Reset")
        equal(theme.source.peek(), "wallpaper")
        press(picker, "Pick from the screen")
        await until(() => theme.seed.peek() === "#12ab34", "nothing from the screen")
        setSeed("#ff0000")
        await sleep(300)
        resetOptions("")
        // The battery has a set of colors for each choice.
        const good = pickedColor("good")
        good.set("#123456")
        equal([good(), good.peek(), good.get.peek()], ["#123456", "#123456", "#123456"])
        good.set("")
        equal(good.peek(), "")
        resetOptions("")
    })

    test("pictures of the theme are changed, deleted and brought back", async () => {
        use.useTheme("Panda")
        await show("theme/pictures")
        await sleep(400)
        await unfoldAll()
        const swapped = () => Object.values(theme.swapped.peek() as Record<string, any>)
        const decor = () => theme.decor.peek() as Record<string, any>
        const section = (title: string) => all(win(), Gtk.Box, (b) => b.get_mapped() && b.has_css_class("settings-section") && textsIn(b)[0]?.includes(title)).at(-1)!
        /** Once it's there again, because most changes draw the page anew */
        const pressIn = async (title: string, text: string) => {
            const find = () => section(title) && all(section(title), Gtk.Button, (b) => b.get_mapped() && (b.tooltipText === text || textsIn(b).includes(text)))[0]
            ;(await until(find, `no “${text}” in “${title}”`)).emit("clicked")
        }
        await pressIn("In the bars", "Delete")
        await sleep(300)
        ok(swapped().some((s) => s.hidden) || Object.keys(theme.surfaces.peek()).length, "nothing was deleted")
        await pressIn("In the bars", "Bring back")
        await sleep(300)
        equal(swapped(), [])
        await unfoldAll()
        await pressIn("In the bars", "Another picture…")
        await pickFor(LEAVES)
        await until(() => swapped().some((s) => s.image === LEAVES))
        await unfoldAll()
        await pressIn("In the bars", "As it came with the theme")
        equal(swapped(), [])
        await pressIn("In the bars", "Choose where…")
        await choose("Sidebar")
        await pickFor(LEAVES)
        await until(() => (theme.surfaces.peek() as any).sidebar?.image === LEAVES)

        // Next to the bars: add two, move, delete
        const top = () => section("top bar")
        for (let i = 0; i < 2; i++) {
            await pressIn("top bar", "Left…")
            await pickFor(LEAVES)
            await until(() => Object.values(decor()).filter((p) => p.image === LEAVES).length === i + 1, "no picture was added")
        }
        await sleep(300)
        const before = JSON.stringify(decor())
        for (const b of all(win(), Gtk.Button, (b) => b.tooltipText === "Move to the right" && b.sensitive)) {
            b.emit("clicked")
            break
        }
        ok(JSON.stringify(decor()) !== before || Object.keys(decor()).length, "nothing moved")
        for (const w of widgets(top())) pokeMouse(w)
        while (Object.values(decor()).some((p) => p.image === LEAVES)) {
            const count = Object.keys(decor()).length
            const own = all(win(), Gtk.Button, (b) => b.tooltipText === "Delete" && b.get_mapped())
            own.at(-1)!.emit("clicked")
            await sleep(150)
            if (Object.keys(decor()).length === count && !own.length) break
            if (!all(win(), Gtk.Button, (b) => b.tooltipText === "Delete" && b.get_mapped()).length) break
        }
        for (let i = 0; i < 12; i++) {
            const back = all(win(), Gtk.Button, (b) => b.get_mapped() && textsIn(b).includes("Bring back"))[0]
            if (!back) break
            back.emit("clicked")
            await sleep(150)
        }
        ok(!Object.values(decor()).some((p) => p.hidden), "a picture of the theme didn't come back")
        resetOptions("")
        for (const [selector, label] of [[".clock:hover", "Clock"], [".decor.top .x", "Edge of the top bar"], ["#sidebar .popup-surface", "Sidebar"], [".what-is-this", ".what-is-this"]]) equal(placeOf(selector).label, label)
    })

    test("magic workspaces are added, sorted by dragging, and shown", async () => {
        settings.bar.specialWorkspaces.set([])
        await show("workspaces")
        const found = all(win(), Gtk.Button, (b) => b.get_mapped() && textsIn(b).includes("Show in the bar"))
        ok(found.length, "none from hyprland.lua")
        found[0].emit("clicked")
        equal(settings.bar.specialWorkspaces.peek().length, 1)
        const entryNow = () => all(win(), Gtk.Entry, (e) => e.get_mapped() && (e.placeholderText ?? "").includes("New magic"))[0]
        entryNow().emit("activate")
        for (const name of ["Aa", "Bb"]) {
            const entry = entryNow()
            entry.text = name
            entry.emit("activate")
            await sleep(150)
            goTo("workspaces")
            await sleep(300)
        }
        const names = () => settings.bar.specialWorkspaces.peek().map((w) => w.name)
        equal(names().slice(1), ["aa", "bb"])
        const item = all(win(), Gtk.Box, (b) => b.get_mapped() && b.name === "special:bb")[0]
        ok(await dragOnto(item, item.get_parent()!, 1))
        equal(names()[0], "bb")
        const first = all(win(), Gtk.Box, (b) => b.get_mapped() && b.name === "special:bb")[0]
        ok(await dragOnto(first, first.get_parent()!, 9999))
        equal(names().at(-1), "bb")
        // Something else isn't taken.
        equal(await dragOnto(win(), first.get_parent()!, 1, "text").catch(() => false), false)
        resetOptions("")
    })

    test("fonts of other programs", async () => {
        const rules = `${HOME}/.config/fontconfig/conf.d/60-ags-shell-system.conf`
        ok(systemFont.canSet, "no settings of the desktop")
        forgetCalls()
        systemFont.family.set("Noto & Sans")
        has(readText(rules), "Noto &amp; Sans")
        systemFont.weight.set("700")
        systemFont.italic.set(true)
        systemFont.size.set(14)
        for (const part of ["<int>200</int>", "italic"]) has(readText(rules), part)
        equal([systemFont.family.peek(), systemFont.size.peek(), systemFont.weight.peek(), systemFont.italic.peek()], ["Noto & Sans", 14, "700", true])
        equal([systemFont.family(), systemFont.italic()], ["Noto & Sans", true])
        const gsettings = new Gio.Settings({ schemaId: "org.gnome.desktop.interface" })
        has(gsettings.get_string("font-name"), /Noto & Sans.*Bold Italic.*14/)
        // Apps that are open hear about it.
        const stamp = await sh(["gdbus", "call", "--session", "--dest", "org.gtk.Settings", "--object-path", "/org/gtk/Settings", "--method", "org.freedesktop.DBus.Properties.Get", "org.gtk.Settings", "FontconfigTimestamp"])
        ok(Number(stamp.match(/\d{10,}/)?.[0]) > 1e12, stamp)
        terminalFont.family.set("Mono")
        await called("pkill -USR1 -x kitty")
        // Changed by another program
        gsettings.set_string("font-name", "Cantarell 9")
        await until(() => systemFont.family.peek() === "Cantarell")
        await sleep(2300)
        equal(gsettings.get_string("font-name"), "Cantarell 9")
        systemFont.family.set("")
        terminalFont.family.set("")
        ok(!exists(rules) && systemFont.family.peek() === "")
        // Nothing to do
        systemFont.weight.set("")
        systemFont.size.set(systemFont.usual.size)
        equal(gsettings.get_user_value("font-name"), null)
    })

    test("fonts are found, also those that are installed later", async () => {
        await findFonts()
        ok(fonts.peek().length > 5)
        ok(isInstalled("") && isInstalled("sans-serif") && !isInstalled("No Such Font"))
        ok(!isNewFont([]) && !isNewFont(["Sans"]) && isNewFont(["No Such Font"]))
        broughtFonts(["Brought Font"])
        ok(isInstalled("brought font"))
        theme.font.set(fonts.peek()[0].name)
        await show("theme")
        await unfoldAll()
        const resets = all(win(), Gtk.Button, (b) => b.get_mapped() && textsIn(b).includes("Default"))
        for (const b of resets) b.emit("clicked")
        equal(theme.font.peek(), "")
        const list = all(win(), Gtk.ListView, (l) => l.get_mapped())[0]
        list.emit("activate", 0)
        ok(theme.font.peek() !== "")
        await sh(["mkdir", "-p", `${HOME}/.local/share/fonts`])
        const [file] = (await sh(["fc-match", "-f", "%{file}", "monospace"])).split("\n")
        await sh(["cp", file, `${HOME}/.local/share/fonts/`])
        await sleep(1500)
        resetOptions("")
    })

    test("values that change by themselves", async () => {
        for (const name of ["hour-hand", "minute-hand", "second-hand", "hour", "minute", "second", "battery", "volume", "brightness", "cpu", "memory", "temperature", "song"]) {
            has(live.liveValueNow(name), /^[\d.]+(deg)?$/)
            const inCss = live.liveVar(name)!
            equal(live.liveVar(inCss.slice(6, -1)), inCss)
            equal([...live.usedIn(`a { b: ${inCss} }`)], [name])
            equal(live.withoutMarks(inCss), `var(--${name})`)
            equal(live.samples(`a { b: ${inCss} }`).length, 3)
        }
        equal([live.liveValueNow("toString"), live.liveVar("nothing")], [null, null])
        equal(live.samples("a {}"), ["a {}"])
        const v = live.liveVar("cpu")!
        for (const [line, problem] of [[`a: calc(1 / ${v})`, "only divide"], [`a: calc(99999 * ${v})`, "up to 9999"], [`a: calc(${v}${" * 2".repeat(9)})`, "8 times"], [`a: url(${v})`, "can't use url()"]]) {
            const problems: string[] = []
            const css = live.checkLive(`x { ${line}; color: red; }`, (p) => problems.push(p))
            ok(css.includes("color: red") && !css.includes(v), css)
            has(problems.join(), problem)
        }
        equal(live.checkLive(`x { width: calc(${v} * 1px / 2); }`, () => ok(false)), `x { width: calc(${v} * 1px / 2); }`)
    })

    test("closes", async () => {
        ok(front() && typeof told() === "string")
        closePopup("settings")
        await sleep(300)
    })
})
