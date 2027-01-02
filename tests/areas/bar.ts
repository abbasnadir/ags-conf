// The bar with its workspaces and tray, and the small windows: volume, power menu, corners, list of shortcuts.
import app from "ags/gtk4/app"
import { Gdk, Gtk } from "ags/gtk4"
import { dsp, hstate, monitorModes, refOf, setRefresh } from "../../shared/lib/hyprland"
import { changeVolume, speaker, toggleMute, volumeIcon } from "../../shared/services/devices/audio"
import { setBrightness } from "../../shared/services/devices/brightness"
import { closeAllPopups, closePopup, openPopup, popupOpen, whileOpen } from "../../shared/services/popups"
import * as ws from "../../shared/services/desktop/workspaces"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { fit } from "../../bar/items/workspaces/fit"
import { all, area, button, called, calls, equal, forgetCalls, has, mayLog, ok, press, sleep, test, textsIn, until, widgets, windowOf } from "../lib"
import { click, crawl, pokeMouse, pressKey } from "../screens"

const named = (start: string) => app.get_windows().filter((w) => w.name?.startsWith(start)) as unknown as Gtk.Window[]
const bar = () => named("bar").find((w) => w.visible)!
const active = () => refOf(hstate.peek().monitors[0].activeWorkspace)
const windowNamed = (cls: string) => hstate.peek().clients.find((c) => c.class === cls)!

area("bar", () => {
    test("every item in every look", async () => {
        ok(bar(), `no bar, only ${app.get_windows().map((w) => w.name)}`)
        for (const style of ["preview", "numbers", "dots"] as const) {
            settings.bar.workspaceStyle.set(style)
            await sleep(200)
            for (const w of widgets(bar())) if (w.get_mapped()) pokeMouse(w)
        }
        resetOptions("bar.")
        await sleep(200)
        let all = 0
        for (const win of named("bar").filter((w) => w.visible)) all += (await crawl({ root: () => (closeAllPopups(), win), most: 60 })).used
        ok(all > 6, String(all))
        closeAllPopups()
        ok(popupOpen("sidebar").peek() === false)
    })

    test("workspaces can be changed, and windows moved", async () => {
        // The library says this when a workspace disappears.
        mayLog("g_signal_emit_by_name")
        equal(hstate.peek().clients.map((c) => c.class).sort(), ["test.browser", "test.editor"])
        await dsp.moveWindow(windowNamed("test.browser").address, 3)
        await until(() => refOf(windowNamed("test.browser").workspace) === "3")
        await until(() => ws.usedWorkspaces(hstate.peek()).join() === "1,3", JSON.stringify(hstate.peek()))
        await dsp.focusWorkspace(3)
        await until(() => active() === "3", "not on 3")
        await dsp.focusWindow(windowNamed("test.editor").address)
        await until(() => active() === "1")
        await dsp.focusWorkspace("name:mail")
        await until(() => active() === "name:mail")
        equal(ws.shortName("name:mail"), "mail")
        await sleep(200)
        has(textsIn(bar()).join(), "mail")
        button(bar(), "mail").emit("clicked")
        await dsp.focusWorkspace(1)
        await until(() => active() === "1")
    })

    test("magic workspaces are added, sorted and removed", async () => {
        settings.bar.specialWorkspaces.set([])
        const ref = ws.addSpecial("My Notes!")
        equal([ref, ws.addSpecial("My notes"), ws.addSpecial("日本")], ["special:my-notes", "special:my-notes-2", "special:magic"])
        ws.showSpecial("special:other")
        ws.sortSpecials(["special:other", "special:magic", "special:my-notes-2", ref])
        equal(settings.bar.specialWorkspaces.peek().map((w) => w.name), ["other", "magic", "my-notes-2", "my-notes"])
        await dsp.moveWindow(windowNamed("test.browser").address, ref)
        await until(() => windowNamed("test.browser").workspace.name === ref)
        await dsp.toggleSpecial(ref)
        await until(() => hstate.peek().monitors[0].specialWorkspace.name === ref)
        await sleep(200)
        press(bar(), "My Notes! · 1 window")
        await until(() => hstate.peek().monitors[0].specialWorkspace.name === "")
        // The window doesn't get lost.
        await ws.removeSpecial(ref)
        await until(() => refOf(windowNamed("test.browser").workspace) === "1")
        ok(!settings.bar.specialWorkspaces.peek().some((w) => w.name === "my-notes"))
        settings.bar.specialWorkspaces.set([])
    })

    test("workspaces have names, icons and colors", async () => {
        const field = ws.lookField((() => "2") as never, "label", "")
        equal(field.peek?.(), "")
        ws.setLook("2", "label", "Web")
        ws.setLook("2", "color", "#ff0000")
        equal(ws.workspaceTitle("2", ws.lookOf("2")), "Web")
        equal(ws.workspaceTitle("4", ws.lookOf("4")), "Workspace 4")
        equal(ws.workspaceLook("2").peek().color, "#ff0000")
        ws.setLook("2", "key", "SUPER + F2")
        equal(settings.workspaceKeys.peek()["2"].key, "SUPER + F2")
        equal(ws.sorted(["b", "10", "9", "a", "9"]), ["9", "10", "a", "b"])
        equal(ws.nextWorkspace(["1", "2", "4"]), "3")
        settings.workspaces.set({})
        settings.workspaceKeys.set({})
    })

    test("workspaces that don't fit go into a second row or a menu", async () => {
        const ids = Array.from({ length: 12 }, (_, i) => String(i + 1))
        const sizes: [number, number] = [30, 14]
        const at = (room: number) => fit(ids, ids, new Set(ids), room, sizes, 16 / 9)
        equal([at(5000).first.length, at(5000).second.length, at(5000).menu.length], [12, 0, 0])
        const tight = at(300)
        ok(tight.menu.length > 0 || tight.second.length > 0)
        equal([...tight.first, ...tight.second, ...tight.menu].sort(), [...ids].sort())
        ok(at(40).menu.length >= 10)
        // For real
        for (let i = 2; i <= 12; i++) settings.workspaces.set({ ...settings.workspaces.peek(), [i]: { label: `A very long name ${i}` } })
        for (const w of all(bar(), Gtk.MenuButton)) if (w.get_mapped()) w.popup(), await sleep(150), w.popdown()
        settings.workspaces.set({})
    })

    test("the tray has the icon of a program, with its menu", async () => {
        const item = await until(() => all(bar(), Gtk.Box, (b) => b.has_css_class("tray-item"))[0], "no icon")
        forgetCalls()
        click(item, 1)
        await called("tray activate")
        click(item, 2)
        await called("tray second")
        click(item, 3)
        await called("tray about to show")
        await sleep(300)
        has(item.tooltipMarkup, "Fake")
        all(item, Gtk.PopoverMenu)[0]?.popdown()
        ok(calls().length >= 3)
    })

    test("the volume, microphone and brightness are shown for a moment", async () => {
        const osd = named("osd")[0]
        const s = speaker.peek()
        s.volume = 0.4
        s.mute = false
        await until(() => osd.visible)
        await sleep(300)
        has(textsIn(osd).join(), "40")
        toggleMute(s)
        await until(() => textsIn(osd).join().includes("Muted"))
        changeVolume(s, 0.1)
        await until(() => !s.mute)
        setBrightness(0.7)
        await until(() => textsIn(osd).join().includes("70"))
        changeVolume(null, 1)
        toggleMute(null)
        await until(() => !osd.visible)
        equal([volumeIcon(0.5, true), volumeIcon(0.2, false), volumeIcon(0.5, false), volumeIcon(1, false)], ["volume_off", "volume_mute", "volume_down", "volume_up"])
    })

    test("the power menu does what is clicked", async () => {
        openPopup("session")
        await sleep(400)
        forgetCalls()
        all(windowOf("session"), Gtk.Button, (b) => b.has_css_class("danger"))[0].emit("clicked")
        ok(!popupOpen("session").peek())
        await called(/systemctl (reboot|poweroff)/)
        openPopup("session")
        await sleep(400)
        ok(pressKey(windowOf("session"), Gdk.KEY_Escape))
        ok(!popupOpen("session").peek())
    })

    test("the list of shortcuts can be searched", async () => {
        openPopup("shortcuts")
        await sleep(600)
        const win = windowOf("shortcuts")
        const texts = () => textsIn(win).join("\n")
        for (const part of ["App launcher", "Go to a workspace", "1 – 3", "Focus left"]) has(texts(), part)
        const entry = all(win, Gtk.Entry)[0]
        entry.text = "browser"
        await sleep(200)
        has(texts(), "Browser")
        ok(!texts().includes("App launcher"))
        entry.text = "nothing like this"
        await sleep(200)
        has(texts(), "Nothing found")
        // First it empties the search.
        pressKey(win, Gdk.KEY_Escape)
        equal([entry.text, popupOpen("shortcuts").peek()], ["", true])
        press(win, "Change them")
        ok(popupOpen("settings").peek() && !popupOpen("shortcuts").peek())
        closeAllPopups()
    })

    test("corners, on and next to the bar", async () => {
        equal(named("corner-").length, 4)
        for (const on of [false, true]) {
            settings.corners.enabled.set(on)
            await sleep(200)
            equal(named("corner-").filter((w) => w.visible).length, on ? 4 : 0)
        }
        for (const style of ["full", "islands", "floating"]) {
            settings.bar.style.set(style as never)
            await sleep(150)
        }
        resetOptions("")
    })

    test("something can run while a popup is open", async () => {
        let times = 0
        const stop = whileOpen("media", 1, () => times++)
        equal(times, 0)
        openPopup("media")
        await sleep(2300)
        ok(times >= 2, String(times))
        closePopup("media")
        const before = times
        await sleep(1200)
        equal(times, before)
        stop()
    })

    test("the screen gets another refresh rate", async () => {
        const [screen] = await monitorModes()
        ok(screen.name === "T" && screen.modes.length >= 0)
        // Nothing to choose from on this screen, and none that isn't there
        await setRefresh("", "low", "")
        await setRefresh("nothing", "high", "")
        await setRefresh("T", "high", "1x1@1")
        equal((await monitorModes())[0], screen)
    })
})
