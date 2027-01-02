// What a search finds first, and how similar things are shown together.
import { Gtk } from "ags/gtk4"
import { HOME, readText, sh, writeText } from "../../shared/lib/util"
import { closePopup, openPopup } from "../../shared/services/popups"
import { search as searchAll, refreshProviders } from "../../windows/overview/search"
import { goTo } from "../../windows/settings/nav"
import { entriesOf, Entry, openEntry, pageEntry, search } from "../../windows/settings/search"
import { here, open, row } from "../customize"
import { all, area, called, equal, forgetCalls, has, ok, sleep, test, textsIn, until, windowOf } from "../lib"

const entry = (title: string, more: Partial<Entry> = {}): Entry => ({ title, place: "", section: "", words: "", path: "system", ...more })

area("searching", () => {
    test("the best match comes first", () => {
        const entries = [entry("Other", { words: "the clock is here" }), entry("Any", { section: "Clock" }), entry("Alarmclock"), entry("Show the clock"), entry("Clock"), entry("Any place", { place: "Bar › Clock" }), entry("Nothing")]
        equal(search(entries, "clock").map((e) => e.title), ["Clock", "Show the clock", "Alarmclock", "Any", "Any place", "Other"])
        // All words have to fit, no matter in which order.
        equal(search(entries, "CLOCK show").map((e) => e.title), ["Show the clock"])
        equal(search(entries, "   "), [])
        // Words that the pages don't use
        equal(search([entry("Picture"), entry("Wallpaper"), entry("Roundness")], "image").map((e) => e.title), ["Picture", "Wallpaper"])
        equal(search([entry("Roundness")], "radius").length, 1)
        // A whole screen counts more than a row with its name, and only one of them is shown.
        equal(search([entry("Clock", { place: "Bar" }), entry("Clock", { place: "Bar", whole: true }), entry("Clock", { place: "Lock" })], "clock").map((e) => [e.place, !!e.whole]), [["Bar", true], ["Lock", false]])
        equal(search(Array.from({ length: 50 }, (_, i) => entry(`Row ${i}`)), "row").length, 24)
    })

    test("what was found is opened, and is where you can see it", async () => {
        open()
        goTo("home")
        await sleep(300)
        const root = () => all(windowOf("settings"), Gtk.Widget, (w) => w.get_mapped() && w.has_css_class("settings-page")).at(-1) ?? windowOf("settings")
        openEntry(pageEntry("bar", "Bar"), root)
        equal(here(), "bar")
        openEntry(entry("No such row"), root)
        equal(here(), "system")
        await sleep(500)
        // It's folded away and far below.
        openEntry(entry("Backlight", { section: "no such" }), root)
        const isFolded = (w: Gtk.Widget) => !w.get_mapped() && !!(w.get_ancestor(Gtk.Revealer.$gtype) as Gtk.Widget | null)?.get_mapped()
        const found = entriesOf({ path: "system", place: "System" }, windowOf("settings")).filter((e) => e.widget && isFolded(e.widget)).at(-1)!
        const folded = found.title
        openEntry(found, root)
        await sleep(200)
        await until(() => row(folded).has_css_class("found"), `${folded} isn't pointed at`)
        await until(() => !row(folded).has_css_class("found"))
        // Something that isn't in a page that scrolls, or is gone
        openEntry(entry("Alone", { widget: new Gtk.Label() }), root)
        await sleep(400)
        closePopup("settings")
    })

    test("what was copied before, also pictures and strange lines", async () => {
        const many = Array.from({ length: 80 }, (_, i) => `${i + 10}\tline ${i}`)
        writeText("/tmp/cliphist-list", ["9\tHello   World\twith a tab", "no number here", "x1\tnot a number", "8\t[[ binary data 12 KiB png 20x20 ]]", `7\t${"long ".repeat(100)}`, ...many].join("\n"))
        refreshProviders()
        const find = (text: string) => searchAll(`;${text}`).pending!()
        const results = await find("")
        equal(results.length, 60)
        equal(results.slice(0, 2).map((r) => [r.glyph, r.title]), [["content_paste", "Hello World with a tab"], ["image", "[[ binary data 12 KiB png 20x20 ]]"]])
        equal(results[2].title.length, 200)
        equal((await find(" WORLD ")).length, 1)
        equal(await find("nothing like this"), [])
        forgetCalls()
        results[1].activate()
        await called("cliphist decode 8")
        writeText("/tmp/cliphist-list", "")
        refreshProviders()
        equal(await find(""), [])
    })

    test("shortcuts that belong together are one line", async () => {
        const file = `${HOME}/.config/hypr/hyprland.lua`
        const before = readText(file)!
        const more = [
            ...["right", "up", "down"].map((d) => `hl.bind("SUPER + ${d}", hl.dsp.focus({ direction = "${d[0]}" }))`),
            'hl.bind("SUPER + SHIFT + right", hl.dsp.window.move({ direction = "r" }))',
            'hl.bind("SUPER + mouse_up", hl.dsp.focus({ workspace = "e-1" }))',
            'hl.bind("SUPER + K", hl.dsp.window.close())',
            'hl.bind("SUPER + J", hl.dsp.window.close())',
            'hl.bind("SUPER + CTRL + K", hl.dsp.window.close())',
        ]
        await sh(["cp", file, "/tmp/before.lua"])
        writeText(file, before.replace('require("ags.shell")', `${more.join("\n")}\nrequire("ags.shell")`))
        await sh(["hyprctl", "reload"])
        await sleep(2000)
        openPopup("shortcuts")
        await sleep(500)
        /** Each line with its keys */
        const lines = () =>
            all(windowOf("shortcuts"), Gtk.Box, (b) => b.get_mapped() && b.get_first_child() instanceof Gtk.Label && b.get_last_child() instanceof Gtk.Box).map((b) => textsIn(b).join(" "))
        await until(() => lines().some((l) => l.startsWith("Focus a window Super ← → ↑ ↓")), () => lines().join("\n"))
        const now = lines().join("\n")
        has(now, /^Next workspace Super Scroll$/m)
        has(now, /^Close the window Super [QKJ] \/ [QKJ] \/ [QKJ]$/m)
        has(now, /^Close the window Super Ctrl K$/m)
        has(now, /Super Shift ← →$/m)
        ok(!/Focus (left|right)/.test(now), now)
        closePopup("shortcuts")
        await sh(["cp", "/tmp/before.lua", file])
        await sh(["hyprctl", "reload"])
    })
})
