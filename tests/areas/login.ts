// The login screen, with a greetd that only says what it would do. It runs inside of the shell here, and then once as the program that it is.
import app from "ags/gtk4/app"
import { Gtk } from "ags/gtk4"
import { json } from "../../shared/lib/hyprland"
import { exists, HOME, readText, sh, writeText } from "../../shared/lib/util"
import { settings } from "../../shared/settings/options"
import { ask } from "../../windows/lock/login/greetd"
import { findUsers, readLast, readNext } from "../../windows/lock/login/choices"
import { showLogin } from "../../windows/lock/login/login"
import { checking, entries, message, setChecking } from "../../windows/lock/login/state"
import { all, area, button, calls, equal, fails, forgetCalls, has, mayLog, ok, press, sleep, test, textsIn, until, widgets } from "../lib"
import { pokeMouse } from "../screens"

const RUN = "/tmp/login-run"
const win = () => entries[0].get_root() as unknown as Gtk.Window
const shown = () => textsIn(win()).join("\n")
const asked = () => calls().filter((c) => c.startsWith("greetd ")).map((c) => JSON.parse(c.slice(7)))
/** The button for the desktop has its name on it. */
const desktopNow = () => textsIn(button(win(), "Another desktop")).at(-1)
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

    test("says so when there is nobody to log in, or nothing to start", async () => {
        mayLog("empty.desktop", "broken.desktop")
        const users = readText("/tmp/users")!
        writeText("/tmp/users", "root:x:0:0::/root:/bin/sh\nold:x:1005:1005::/:/bin/false\n")
        await fails(showLogin, "nobody can log in")
        writeText("/tmp/users", users)
        await sh(["sh", "-c", "mkdir /tmp/away; mv /tmp/share/*sessions /tmp/away"])
        await fails(showLogin, "no desktop to start")
        await sh(["sh", "-c", "mv /tmp/away/* /tmp/share"])
        equal(entries.length, 0)
        ok(!(await isLocked()))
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

    test("a desktop that doesn't start lets you choose another one", async () => {
        mayLog("login failed")
        const wanted = desktopNow()
        for (let i = 0; i < 20 && desktopNow() !== "Old desktop (X11)"; i++) press(win(), "Another desktop"), await sleep(30)
        equal(desktopNow(), "Old desktop (X11)")
        forgetCalls()
        enter("right")
        // Nobody can do anything else while it is checked.
        enter("right")
        await untilSaid("old-desktop can't be started")
        const start = asked().filter((r) => r.type === "start_session")
        equal(start.map((r) => r.cmd), [["startx", "/usr/bin/env", "old-desktop"]])
        equal(start[0].env, ["XDG_SESSION_TYPE=x11", "XDG_CURRENT_DESKTOP=old", "XDG_SESSION_DESKTOP=old"])
        equal(asked().at(-1).type, "cancel_session")
        ok((await isLocked()) && !exists(`${RUN}/done`) && readLast().user === "second")
        for (let i = 0; i < 20 && desktopNow() !== wanted; i++) press(win(), "Another desktop"), await sleep(30)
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

    test("one user and one desktop need nothing to choose", async () => {
        writeText("/tmp/users", "only:x:1000:1000:,,:/home/only:/bin/sh\n")
        writeText(`${HOME}/last.json`, "5")
        writeText(`${HOME}/.config/next.json`, "null")
        await sh(["sh", "-c", `mv /tmp/share/*sessions /tmp/away; mkdir -p /tmp/share/wayland-sessions ${HOME}/.config/faces; cp /tmp/away/wayland-sessions/other.desktop /tmp/share/wayland-sessions/; cp ${SRC}/assets/themes/panda/pictures/leaves-2.png ${HOME}/.config/faces/only`])
        equal([readLast() as unknown, readNext()], [5, {}])
        equal((await findUsers())[0], { id: "only", name: "only", face: `${HOME}/.config/faces/only` })
        // The real one has ended by now, and with it the window of the first one.
        mayLog("gtk_native_get_surface")
        ended = 0
        setChecking(false)
        await showLogin()
        await until(() => entries.length, "no login screen")
        await sleep(500)
        ok(await isLocked())
        const tooltips = all(win(), Gtk.Button, (b) => b.get_mapped()).map((b) => b.tooltipText)
        ok(!tooltips.includes("Another user") && !tooltips.includes("Another desktop"), tooltips.join())
        enter("right")
        await until(() => ended, "it didn't end")
        equal([readLast().user, readLast().desktops?.only], ["only", "other"])
        ok(!(await isLocked()))
        await sh(["sh", "-c", "rm -r /tmp/share/*sessions; mv /tmp/away/* /tmp/share"])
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

    // ------------------------------------------------------------ system/login/start.sh, with a Hyprland that does what it is told

    const DIR = "/tmp/start"
    const STATE = `${DIR}/state`
    const ran = new Set<number>()
    /** `does` is what Hyprland does. Resolves to what was started, and what the login screen could see. */
    async function start({ does = "touch $AGS_LOGIN_RUN/shown $AGS_LOGIN_RUN/done", before = "old-login --flag", look = "", env = "" } = {}) {
        await sh(["sh", "-c", `chmod -R u+w ${DIR} 2>/dev/null; rm -rf ${DIR}; mkdir -p ${DIR}/bin ${DIR}/share ${DIR}/run ${STATE}/home/.config/old ${STATE}/look/ags-shell; cd ${STATE}/look; ${look}`])
        const program = (name: string, code: string) => (writeText(`${DIR}/bin/${name}`, `#!/bin/sh\n${code}\n`), sh(["chmod", "+x", `${DIR}/bin/${name}`]))
        await program("Hyprland", `env >${DIR}/env; echo "$*" >${DIR}/args; ${does}`)
        for (const name of ["old-login", "agreety"]) await program(name, `echo ${name} "$@" >${DIR}/old`)
        writeText(`${DIR}/share/before`, before)
        const code = `export PATH=${DIR}/bin:$PATH AGS_LOGIN_DIR=${DIR}/share AGS_LOGIN_STATE=${STATE} XDG_RUNTIME_DIR=${DIR}/run BASH_XTRACEFD=9 PS4='>$LINENO '; ${env} exec bash --posix -x ${SRC}/system/login/start.sh 9>${DIR}/trace 2>${DIR}/errors`
        const started = Date.now()
        const result = (await sh(["bash", "-c", `(${code}); echo $?`])).trim()
        for (const [, line] of (readText(`${DIR}/trace`) ?? "").matchAll(/^>+(\d+) /gm)) ran.add(Number(line))
        return { code: Number(result), old: readText(`${DIR}/old`), env: (readText(`${DIR}/env`) ?? "").split("\n"), seconds: (Date.now() - started) / 1000 }
    }

    test("after a login, the old one isn't needed", async () => {
        const { code, old, env } = await start({ look: "echo a >palette.json; echo b >ags-shell/settings.json; echo c >next.json; echo d >hyprland; mkfifo env; echo evil >other" })
        equal([code, old], [0, null])
        equal(readText(`${DIR}/args`), `-c ${DIR}/share/hyprland.lua`)
        equal(["home/.cache/ags-shell/palette.json", "home/.config/ags-shell/settings.json", "home/.config/next.json", "home/.config/hyprland"].map((f) => readText(`${STATE}/${f}`)), ["a", "b", "c", "d"])
        ok(!exists(`${STATE}/home/.config/old`) && !exists(`${DIR}/run/ags-login/env`), "something from before or a pipe was taken")
        ok(env.includes(`HOME=${STATE}/home`) && env.includes(`XDG_CONFIG_HOME=${STATE}/home/.config`))
    })

    test("only names and paths of the system are taken from a user", async () => {
        const lines = [
            "AQ_DRM_DEVICES=/dev/dri/card1:/dev/dri/card0",
            "__EGL_VENDOR_LIBRARY_FILENAMES=/usr/share/glvnd/a.json:/home/me/evil.json",
            "VK_ICD_FILENAMES=/usr/share/../../tmp/evil.json",
            "GSK_RENDERER=$(touch /tmp/evil)",
            "LD_PRELOAD=/usr/share/evil.so",
            "nonsense",
        ]
        writeText("/tmp/env", lines.join("\n") + "\n")
        const first = await start({ look: "cp /tmp/env env" })
        const names = /^(AQ_|__EGL|VK_|GSK|LD_)/
        equal(first.env.filter((l) => names.test(l)), [lines[0]])
        writeText("/tmp/env", "AQ_DRM_DEVICES=/tmp/card\n__EGL_VENDOR_LIBRARY_FILENAMES=/usr/share/glvnd/a.json\nVK_ICD_FILENAMES=/usr/share/b.json\nGSK_RENDERER=gl\n")
        const second = await start({ look: "cp /tmp/env env", env: "unset DBUS_SESSION_BUS_ADDRESS;" })
        equal(second.env.filter((l) => names.test(l)).sort(), ["GSK_RENDERER=gl", "VK_ICD_FILENAMES=/usr/share/b.json", "__EGL_VENDOR_LIBRARY_FILENAMES=/usr/share/glvnd/a.json"])
        ok(second.env.some((l) => l.startsWith("DBUS_SESSION_BUS_ADDRESS=")), "it has no session bus")
    })

    test("the old login comes back whatever goes wrong", async () => {
        equal((await start({ does: "exit 1" })).old, "old-login --flag")
        equal((await start({ does: "touch $AGS_LOGIN_RUN/shown" })).old, "old-login --flag")
        equal((await start({ does: "exit 1", before: "uninstalled-login --flag" })).old, "agreety --cmd /bin/sh")
        const closed = await start({ look: `chmod 500 ${STATE}/home` })
        equal([closed.old, closed.env], ["old-login --flag", [""]])
    })

    test("a login screen that never shows up is ended", async () => {
        const { old, seconds } = await start({ does: "trap '' TERM; while :; do sleep 1; done" })
        equal(old, "old-login --flag")
        ok(seconds > 20 && seconds < 35, `it took ${seconds} seconds`)
    })

    test("every line of that script ran", () => {
        const isCode = (line: string) => line.trim() && !/^\s*(#|\w+\(\) \{$|\}$|\($|\) |fi$|done|esac$|\*\) continue|GSK_RENDERER\) ;;)/.test(line)
        const missed = readText(`${SRC}/system/login/start.sh`)!.split("\n").map((text, i) => ({ text, line: i + 1 })).filter(({ text, line }) => isCode(text) && !ran.has(line))
        equal(missed, [])
    })
})
