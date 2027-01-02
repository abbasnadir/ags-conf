// What can go wrong around the lock screen: others that are in the way, screens that come and go, and a system that doesn't answer.
import GLib from "gi://GLib"
import { evalLua, hstate, json } from "../../shared/lib/hyprland"
import { endSession, inhibit, LOGIND, release } from "../../shared/lib/logind"
import { exists, readText, sh } from "../../shared/lib/util"
import { lock, locked, previewLock } from "../../shared/services/windows"
import { settings } from "../../shared/settings/options"
import { CONFIG, isOutdated } from "../../windows/lock/config"
import { endPreview, hyprlockActive, previewActive, startHyprlock, unlockHyprlock } from "../../windows/lock/run"
import { area, called, calls, changeDevice, equal, forgetCalls, has, mayLog, ok, signal, sleep, test, until } from "../lib"

const isLocked = async () => (await json<{ locked?: boolean }>("locked"))?.locked
const pids = async (name = "hyprlock") => (await sh(["bash", "-c", `pgrep -x ${name} || true`])).split("\n").filter(Boolean)
const untilLocked = () => until(() => locked.peek() && hyprlockActive(), "it isn't locked", 15000)
const untilOpen = () => until(() => !locked.peek() && !hyprlockActive(), "it is still locked", 15000)
const starts = () => calls().filter((c) => c.startsWith("hyprlock"))
const FOLDER = GLib.path_get_dirname(CONFIG)
const LOCKED = `${GLib.get_user_runtime_dir()}/ags-shell.locked`
const mayReplace = (yes: boolean) => evalLua(`hl.config({ misc = { allow_session_lock_restore = ${yes} } })`)
async function open() {
    await unlockHyprlock()
    await untilOpen()
}
async function untilAsync(get: () => Promise<unknown>, what: string, ms = 10000) {
    for (let waited = 0; waited < ms; waited += 100) {
        if (await get()) return
        await sleep(100)
    }
    throw new Error(what)
}

area("lock-trouble", () => {
    test("it locks again after a crash of the shell", async () => {
        await untilLocked()
        ok(await isLocked())
        await open()
        ok(!exists(LOCKED))
    })

    test("the system can ask for it when it doesn't know the login", async () => {
        await signal("org.freedesktop.login1", "/org/freedesktop/login1/session/c1", "org.freedesktop.login1.Session", "Lock", "", [])
        await untilLocked()
        await open()
    })

    test("a preview that has just started becomes real", async () => {
        for (const canReplace of [true, false]) {
            await mayReplace(canReplace)
            forgetCalls()
            previewLock()
            ok(previewActive())
            lock()
            lock()
            await until(() => starts().length === 2 && !previewActive() && hyprlockActive(), () => starts().join(" | "), 15000)
            await sleep(1500)
            ok((await isLocked()) && locked.peek(), `it opened, ${canReplace}`)
            ok(!starts()[1].includes("--grace"))
            equal(starts().length, 2, String(canReplace))
            await open()
        }
        await mayReplace(true)
        equal(await endPreview(), false)
    })

    test("one that hangs without locking is ended", async () => {
        await sh(["sh", "-c", "setsid -f /tmp/hanging/hyprlock 1000 >/dev/null 2>&1"])
        equal((await pids()).length, 1)
        lock()
        await untilLocked()
        equal((await pids()).length, 1)
        await open()
        await untilAsync(async () => !(await pids()).length, "the other one is still there")
    })

    test("when another program has locked it, that one stays", async () => {
        await sh(["sh", "-c", `setsid -f /tmp/other-lock -c ${CONFIG} >/dev/null 2>&1`])
        await untilAsync(isLocked, "the other program didn't lock")
        forgetCalls()
        lock()
        await until(() => !hyprlockActive())
        await sleep(300)
        equal(starts(), [])
        ok((await isLocked()) && !locked.peek())
        await sh(["sh", "-c", "kill -USR1 $(pgrep -x other-lock)"])
        await untilAsync(async () => !(await isLocked()), "it is still locked")
    })

    test("without a place for its files it still locks", async () => {
        mayLog("hyprlock config:", "hyprlock ended", "writeText(")
        // The usual one doesn't work.
        settings.lock.picture.set(`${SRC}/assets/themes/midnight/pictures/midnight.jpg`)
        await sh(["sh", "-c", `rm -f ${FOLDER}/picture.jpg; mkdir -p ${FOLDER}/picture.jpg/x`])
        lock()
        await untilLocked()
        ok(!readText(CONFIG)!.includes("cmd["))
        await open()
        // The simple one doesn't either.
        await sh(["sh", "-c", `rm -f ${CONFIG}; mkdir -p ${CONFIG}/x`])
        lock()
        await untilLocked()
        await open()
        await sh(["rm", "-r", CONFIG, `${FOLDER}/picture.jpg`])
        // Not even the program that starts it
        mayLog("sh(", "hyprlock:")
        const path = GLib.getenv("PATH")!
        let failed = 0
        GLib.setenv("PATH", "/nowhere", true)
        await startHyprlock({ covered() {}, gone() {}, failed: () => failed++ })
        GLib.setenv("PATH", path, true)
        equal([failed, hyprlockActive()], [1, false])
        settings.lock.picture.set("")
    })

    test("a screen that is plugged in meanwhile gets a password field too", async () => {
        settings.lock.screen.set("")
        await sh(["hyprctl", "output", "create", "headless", "T2"])
        await evalLua('hl.monitor({ output = "T2", mode = "1280x720@60", position = "auto", scale = 1.25 })')
        await until(() => hstate.peek().monitors.find((m) => m.name === "T2")?.scale === 1.25, "no second screen")
        await sleep(500)
        lock()
        await untilLocked()
        has(readText(CONFIG), "monitor = T2")
        forgetCalls()
        await sh(["hyprctl", "output", "create", "headless", "T3"])
        await until(() => starts().length, "the config wasn't made again", 10000)
        await untilAsync(async () => (await pids()).length === 1 && (await isLocked()), "it isn't locked")
        has(readText(CONFIG), "monitor = T3")
        ok(!isOutdated() && locked.peek())
        await sleep(1200)
        await open()
        for (const name of ["T2", "T3"]) await sh(["hyprctl", "output", "remove", name])
        await until(() => hstate.peek().monitors.length === 1)
    })

    test("logging out and holding back sleep, when the system doesn't answer", async () => {
        mayLog("could not end the session", "could not inhibit")
        // Nobody knows the login, so the name of it in the environment counts.
        forgetCalls()
        ok(await endSession())
        await called("logind end c1")
        const id = GLib.getenv("XDG_SESSION_ID")!
        GLib.unsetenv("XDG_SESSION_ID")
        equal(await endSession(), false)
        GLib.setenv("XDG_SESSION_ID", id, true)
        const broken = "raise dbus.exceptions.DBusException('no', name='org.freedesktop.DBus.Error.Failed')"
        await changeDevice(LOGIND[0], LOGIND[1], LOGIND[2], "TerminateSession", broken)
        equal(await endSession(), false)
        await changeDevice(LOGIND[0], LOGIND[1], LOGIND[2], "Inhibit", broken)
        equal(inhibit("sleep", "a test", "delay"), -1)
        release(-1)
    })
}, ["logind session lookup failed"])
