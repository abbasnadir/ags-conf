// The login screen, with a greetd that only says what it would do. It runs inside of the shell here, and then once as the program that it is.
import app from "ags/gtk4/app"
import { Gtk } from "ags/gtk4"
import { json } from "../../shared/lib/hyprland"
import { exists, HOME, readText, sh, writeText } from "../../shared/lib/util"
import { settings } from "../../shared/settings/options"
import { ask } from "../../windows/lock/login/greetd"
import { findUsers, readLast, readNext } from "../../windows/lock/login/choices"
import { showLogin } from "../../windows/lock/login/login"
import { checking, entries, message } from "../../windows/lock/login/state"
import { all, area, calls, equal, forgetCalls, has, mayLog, ok, press, sleep, test, textsIn, until, widgets } from "../lib"
import { pokeMouse } from "../screens"

const RUN = "/tmp/login-run"
const win = () => entries[0].get_root() as unknown as Gtk.Window
const shown = () => textsIn(win()).join("\n")
const asked = () => calls().filter((c) => c.startsWith("greetd ")).map((c) => JSON.parse(c.slice(7)))
const isLocked = async () => (await json<{ locked?: boolean }>("locked"))?.locked
const enter = (text: string) => {
    entries[0].text = text
    entries[0].emit("activate")
}
const untilSaid = (text: string) => until(() => message.peek().includes(text) && !checking.peek(), () => `it says “${message.peek()}” and not “${text}”`)

let ended = 0

area("login", () => {
    test("finds people and what they chose last", async () => {
        equal((await findUsers()).map((u) => [u.id, u.name]), [["first", "First User"], ["second", "second"]])
        equal(readLast().user, "second")
        equal(readNext(), {})
        writeText(`${HOME}/.config/next.json`, JSON.stringify({ user: "first", desktop: "other", time: Date.now() - 3600_000 }))
        equal(readNext(), {})
        writeText(`${HOME}/.config/next.json`, "{")
        equal(readNext(), {})
        writeText(`${HOME}/.config/next.json`, JSON.stringify({ user: "second", desktop: "hyprland", time: Date.now() }))
        equal(readNext().desktop, "hyprland")
    })

    test("covers the screen", async () => {
        mayLog("empty.desktop", "broken.desktop")
        // The tests go on after the login screen is done.
        Object.assign(app, { quit: () => ended++ })
        await showLogin()
        await until(() => entries.length, "no login screen")
        await until(() => exists(`${RUN}/shown`), "it was never shown")
        await sleep(300)
        ok(await isLocked(), "the screen is not locked")
        has(shown(), "second")
        has(shown(), "Hyprland")
        press(win(), "Another desktop")
        await sleep(50)
        ok(!shown().includes("Hyprland"), shown())
        for (let i = 0; i < 20 && !shown().includes("Other desktop"); i++) press(win(), "Another desktop"), await sleep(30)
        press(win(), "Another user")
        await sleep(50)
        has(shown(), "First User")
        for (const w of widgets(win())) if (w.get_mapped()) pokeMouse(w)
        // Only looking at it changes nothing.
        has(shown(), "First User")
        for (const layout of ["left", "right", "split", "center"]) settings.lock.layout.set(layout as never), await sleep(50)
    })

    test("says what is wrong", async () => {
        for (const text of ["Wrong password", "Wrong password", "Caps Lock"]) {
            enter("wrong")
            await untilSaid(text)
            equal(entries[0].text, "")
        }
        enter("broken")
        await untilSaid("the disk is full")
        mayLog("login failed")
        enter("gone")
        await untilSaid("greetd closed the connection")
        // It connects again.
        enter("wrong")
        await untilSaid("Caps Lock")
        has(JSON.stringify(asked()), "cancel_session")
        ok(!asked().some((r) => r.type === "start_session"))
    })

    test("asks for more when it's needed, and then starts the desktop", async () => {
        all(win(), Gtk.Button, (b) => b.tooltipText === "Another user").at(-1)!.emit("clicked")
        await sleep(100)
        has(shown(), "second")
        for (let i = 0; i < 20 && !shown().includes("Other desktop"); i++) press(win(), "Another desktop"), await sleep(30)
        enter("right")
        await until(() => entries[0].placeholderText === "Code", () => `it asks for “${entries[0].placeholderText}”`)
        equal(message.peek(), "Look at your phone")
        // Somebody else instead
        press(win(), "Another user")
        await until(() => entries[0].placeholderText === "Password")
        press(win(), "Another user")
        await sleep(100)
        for (let i = 0; i < 20 && !shown().includes("Other desktop"); i++) press(win(), "Another desktop"), await sleep(30)
        entries[0].text = "right"
        all(win(), Gtk.Button, (b) => b.has_css_class("lock-submit"))[0].emit("clicked")
        await until(() => entries[0].placeholderText === "Code")
        forgetCalls()
        enter("123456")
        await until(() => ended, "it didn't end")
        const start = asked().find((r) => r.type === "start_session")
        equal(start.cmd, ["/bin/true", "--flag"])
        equal(start.env, ["XDG_SESSION_TYPE=wayland", "XDG_CURRENT_DESKTOP=Other:GNOME", "XDG_SESSION_DESKTOP=Other"])
        ok(exists(`${RUN}/done`) && !(await isLocked()))
        equal([readLast().user, readLast().desktops?.second], ["second", "other"])
        equal(entries.length, 0)
        equal((await ask({ type: "cancel_session" })).type, "success")
    })

    test("its program starts in a Hyprland of its own, and the old login comes back when it breaks", async () => {
        await sh(["sh", "-c", "mkdir -p /tmp/share/ags-login /tmp/login-state/home /tmp/login-state/look; cp /src/system/login/* /login-program /tmp/share/ags-login; mv /tmp/share/ags-login/login-program /tmp/share/ags-login/login; echo 'touch /tmp/old-login' >/tmp/share/ags-login/before"])
        writeText("/tmp/login-state/look/hyprland", "kb_layout=de\nmonitor=WAYLAND-1 1 0\nexec=touch /tmp/evil\n")
        writeText("/tmp/login-state/look/env", "GSK_RENDERER=gl\nLD_PRELOAD=/tmp/evil.so\n")
        void sh(["sh", "-c", "AGS_LOGIN_DIR=/tmp/share/ags-login AGS_LOGIN_STATE=/tmp/login-state setsid -f sh /src/system/login/start.sh >/tmp/login-start.log 2>&1"])
        const run = `/run/user/1000/ags-login`
        await until(() => exists(`${run}/shown`), () => `it was never shown: ${readText("/tmp/login-state/home/login.log")?.slice(-300)}`, 25000)
        ok(!exists("/tmp/old-login"))
        const env = await sh(["sh", "-c", "tr '\\0' '\\n' </proc/$(pgrep -f '[s]hare/ags-login/login' | head -1)/environ"])
        has(env, "GSK_RENDERER=gl")
        ok(!env.includes("evil.so"))
        // Nobody logged in, and it ends.
        await sh(["sh", "-c", "kill $(pgrep -f '[H]yprland -c /tmp/share')"])
        await until(() => exists("/tmp/old-login"), "the old login didn't come back", 10000)
        ok(!exists("/tmp/evil"))
    })
})
