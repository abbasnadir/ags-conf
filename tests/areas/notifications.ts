// Notifications on the screen and in the sidebar.
import { Gtk } from "ags/gtk4"
import AstalNotifd from "gi://AstalNotifd"
import { sh } from "../../shared/lib/util"
import * as notices from "../../shared/services/desktop/notifications"
import { closePopup, openPopup } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { all, area, equal, has, ok, press, sleep, test, textsIn, until, windowOf } from "../lib"
import { pokeMouse } from "../screens"

const win = () => Gtk.Window.list_toplevels().find((w) => (w as Gtk.Window).name === "notification-popups") as Gtk.Window
const send = async (...args: string[]) => Number(await sh(["notify-send", "-p", ...args]))
const shown = () => notices.popups.peek().map((n) => n.summary)

area("notifications", () => {
    test("shows one of another program, without its tags", async () => {
        const id = await send("-a", "Mail", "-t", "60000", "New <b>mail</b>", 'From <b>Ann</b> <img src="x"/> & <script>co</script>')
        await until(() => shown().includes("New <b>mail</b>"))
        await sleep(300)
        ok(win().visible)
        const texts = textsIn(win()).join("\n")
        has(texts, "New <b>mail</b>")
        has(texts, "<b>Ann</b>")
        ok(!texts.includes("<img") && !texts.includes("<script>"), texts)
        // The same one again, with another text
        await send("-r", String(id), "-t", "60000", "Newer mail")
        await until(() => shown().includes("Newer mail"))
        equal(shown(), ["Newer mail"])
        await sleep(300)
        press(win(), "Dismiss")
        await until(() => shown().length === 0)
        await sleep(100)
        equal(win().visible, false)
    })

    test("goes away after its time, but not under the mouse", async () => {
        settings.notifications.timeout.set(1000)
        notices.notify("Short", "A <file> & more")
        await until(() => shown().includes("Short"))
        await sleep(200)
        has(textsIn(win()).join("\n"), "A &lt;file&gt; &amp; more")
        notices.holdPopups(true)
        ok(notices.popupsHeld.peek())
        await sleep(1500)
        equal(shown(), ["Short"])
        notices.holdPopups(false)
        await until(() => shown().length === 0)
        // It is still in the sidebar.
        ok(notices.notifications.peek().some((n) => n.summary === "Short"))
        // Those with a time of their own are gone for good.
        await send("-t", "300", "Gone")
        await until(() => shown().includes("Gone"))
        await until(() => !shown().includes("Gone"))
        ok(!notices.notifications.peek().some((n) => n.summary === "Gone"))
        resetOptions("notifications.")
    })

    test("what its program closes stays while the mouse is there", async () => {
        notices.notify("Held")
        await until(() => shown().includes("Held"))
        notices.holdPopups(true)
        notices.popups.peek()[0].expire()
        await sleep(300)
        equal(shown(), ["Held"])
        notices.holdPopups(false)
        await until(() => shown().length === 0)
    })

    test("its buttons and a click on it do something", async () => {
        const answer = sh(["notify-send", "-A", "yes=Yes", "-A", "default=Open", "Question"])
        await until(() => shown().includes("Question"))
        await sleep(200)
        press(win(), "Yes")
        equal((await answer).trim(), "yes")
        const clicked = sh(["notify-send", "-A", "default=Open", "Click me"])
        await until(() => shown().includes("Click me"))
        await sleep(200)
        for (const w of all(win(), Gtk.Box, (b) => b.has_css_class("notification"))) pokeMouse(w)
        equal((await clicked).trim(), "default")
        await until(() => shown().length === 0)
    })

    test("is quiet with do not disturb, except for what is urgent", async () => {
        notices.setDnd(true)
        ok(notices.dnd.peek())
        await send("Quiet")
        await send("-u", "critical", "Fire")
        await until(() => shown().includes("Fire"))
        ok(!shown().includes("Quiet"))
        notices.setDnd(false)
        notices.clearAll()
        await until(() => notices.notifications.peek().length === 0)
    })

    test("only five at once, at every edge", async () => {
        for (const position of ["top-left", "top", "top-right", "bottom-left", "bottom", "bottom-right"] as const) {
            settings.notifications.position.set(position)
            notices.notify(position)
            await until(() => shown().includes(position))
        }
        equal(notices.popups.peek().length, 5)
        resetOptions("notifications.")
    })

    test("the sidebar has all of them, and clears them", async () => {
        await send("-u", "low", "-i", "/src/assets/themes/panda/pictures/leaves-2.png", "Picture")
        openPopup("sidebar", "notifications")
        await sleep(600)
        const list = windowOf("sidebar")
        has(textsIn(list).join("\n"), "Picture")
        ok(!win().visible)
        equal(notices.notifications.peek().length, 7)
        press(list, "Clear")
        await until(() => notices.notifications.peek().length === 0)
        await sleep(100)
        has(textsIn(list).join(), "All caught up")
        closePopup("sidebar")
        equal(AstalNotifd.get_default().get_notifications().length, 0)
    })
})
