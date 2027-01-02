// The screens of the Customize window and its search. Their controls are in the areas that start with customize-.
import { Gtk } from "ags/gtk4"
import { closePopup } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { goBack, goOn, goTo } from "../../windows/settings/nav"
import { here, open, SCREENS } from "../customize"
import { all, area, equal, ok, sleep, test, textsIn, until, windowOf } from "../lib"

area("customize", () => {
    test("opens every screen with a title", async () => {
        open()
        await until(() => windowOf("settings").visible)
        for (const path of SCREENS) {
            goTo(path)
            await sleep(60)
            equal(here(), path)
            ok(path === "home" || all(windowOf("settings"), Gtk.Label, (l) => l.get_mapped() && l.has_css_class("settings-heading") && l.label).length, `${path} has no title`)
        }
    })
    test("nothing on a screen is squeezed or cut off", async () => {
        const squeezed: string[] = []
        for (const path of SCREENS) {
            goTo(path)
            await sleep(250)
            for (const w of all(windowOf("settings"), Gtk.Widget, (w) => w.get_mapped() && (w instanceof Gtk.Button || w instanceof Gtk.FlowBoxChild))) {
                const needs = w.measure(Gtk.Orientation.HORIZONTAL, -1)[0] - w.marginStart - w.marginEnd
                // With the margins of the CSS, which measure() counts too
                const has = w.get_allocated_width()
                if (has > 0 && has < needs - 1) squeezed.push(`${path}: “${textsIn(w).join(" ")}” has ${has} of ${needs}`)
            }
        }
        equal(squeezed, [])
    })
    test("other names and ways back", () => {
        goTo("home")
        goTo("battery")
        equal(here(), "bar/battery")
        goOn("windows/media")
        equal(here(), "windows/media")
        goBack()
        equal(here(), "bar/battery")
        goTo("nonsense")
        equal(here(), "bar/battery")
    })
    test("the search finds settings and opens them", async () => {
        open()
        goTo("home")
        const field = all(windowOf("settings"), Gtk.Entry, (e) => e.has_css_class("settings-search"))[0]
        field.text = "roundness"
        await until(() => textsIn(windowOf("settings")).includes("Roundness"), "nothing was found", 30000)
        field.emit("activate")
        await until(() => here() === "theme")
        await sleep(2300)
        field.text = "qwertyuiop"
        await until(() => textsIn(windowOf("settings")).includes("Nothing found"))
        field.text = ""
        closePopup("settings")
        ok(settings.theme.roundness.peek() === 1)
    })
})
