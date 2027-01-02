// The lock screen: its config, the real hyprlock with everything that can go wrong, and the buttons over it. Then the installer of the login screen.
import app from "ags/gtk4/app"
import { Gtk } from "ags/gtk4"
import GdkPixbuf from "gi://GdkPixbuf"
import GLib from "gi://GLib"
import { dsp, hstate, json } from "../../shared/lib/hyprland"
import { CACHE_DIR, exists, HOME, readText, sh, writeText } from "../../shared/lib/util"
import { handleCommand } from "../../commands"
import { runPower } from "../../shared/services/power/actions"
import { closePopup, openPopup } from "../../shared/services/popups"
import { saveTheme } from "../../shared/services/look/themes/theme-files"
import { notifications } from "../../shared/services/desktop/notifications"
import { addStyle, removeStyle } from "../../shared/services/look/css/custom-css"
import { lockCss } from "../../shared/services/look/css/lock-css"
import { LOGIN_SETUP, loginState, refreshLoginState } from "../../shared/services/look/login-look"
import { lock, locked, previewLock } from "../../shared/services/windows"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { clockPlace, clockRoom, CONFIG, isOutdated, writeConfig, writePlainConfig } from "../../windows/lock/config"
import { findDesktops } from "../../windows/lock/desktops"
import { gradientPicture } from "../../windows/lock/gradient"
import { restoreLock } from "../../windows/lock/lock"
import { findFromSettings } from "../../windows/settings/pages/editor/Finder"
import { hyprlockActive, hyprlockLocks, ownLook, previewActive, unlockHyprlock } from "../../windows/lock/run"
import { otherSessions } from "../../windows/lock/sessions"
import { all, area, called, calls, equal, forgetCalls, has, makeFont, mayLog, ok, press, signal, sleep, test, textsIn, until, widgets, windowOf } from "../lib"
import { pokeMouse } from "../screens"

const conf = () => readText(CONFIG)!
const isLocked = async () => (await json<{ locked?: boolean }>("locked"))?.locked
const pids = async () => (await sh(["bash", "-c", "pgrep -x hyprlock || true"])).split("\n").filter(Boolean)
const untilLocked = () => until(() => locked.peek() && hyprlockActive(), "it isn't locked", 15000)
const untilOpen = () => until(() => !locked.peek() && !hyprlockActive(), "it is still locked", 15000)
const lockBar = () => app.get_windows().find((w) => w.name === "lock-T") as unknown as Gtk.Window
const LOGIND = ["org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager"] as const
const session = ["org.freedesktop.login1", "/org/freedesktop/login1/session/c1", "org.freedesktop.login1.Session"] as const

area("lock", () => {
    test("every option of the lock screen is in its config", () => {
        const l = settings.lock
        l.text.set("$USER & cmd[update:1] <b>")
        l.picture.set(`${SRC}/assets/themes/midnight/pictures/midnight.jpg`)
        writeConfig()
        // Nothing of the text can be run or filled in.
        ok(!conf().includes("$USER") && !conf().includes("cmd[update:1]") && !conf().includes("<b>"))
        has(conf(), "&##36;USER")
        has(conf(), /path = .*\/picture\.jpg/)
        for (const layout of ["center", "left", "right", "split"] as const)
            for (const style of ["filled", "outline", "underline"] as const) {
                l.layout.set(layout as never)
                l.fieldStyle.set(style)
                writeConfig()
                equal(conf().match(/^input-field \{/gm)?.length, 1)
                ok(!/undefined|NaN/.test(conf()), `${layout} ${style}`)
                equal(clockPlace(1080, 200).x, layout === "left" ? -0.25 : layout === "right" ? 0.25 : 0)
            }
        l.picture.set("")
        l.color.set("#102030")
        l.color2.set("#405060")
        l.clockStyle.set("stacked")
        l.avatar.set(true)
        l.face.set(`${SRC}/assets/themes/panda/pictures/leaves-2.png`)
        settings.theme.fontItalic.set(true)
        settings.theme.fontWeight.set("700" as never)
        settings.animations.speed.set("off" as never)
        writeConfig()
        for (const part of ["gradient.png", "enabled = false", /path = .*\/face\.png/, "rgba(102030ff)"]) has(conf(), part)
        for (const name of ["clock", "date", "avatar", "userName"]) (l as any)[name].set(name === "date" ? "" : false)
        writeConfig()
        ok(!conf().includes("face.png"))
        ok(!isOutdated())
        writePlainConfig()
        equal(conf().match(/\{$/gm)?.length, 2)
        // The login screen has the same options as styles.
        for (const effect of ["morph", "grow", "lift", "glow", "none"]) for (const style of ["filled", "outline", "underline"]) {
            l.effect.set(effect as never)
            l.fieldStyle.set(style as never)
            const provider = new Gtk.CssProvider()
            const wrong: string[] = []
            provider.connect("parsing-error", (_, __, e) => void wrong.push(e.message))
            provider.load_from_string(lockCss())
            equal(wrong, [], `${effect} ${style}`)
        }
        gradientPicture("#000000", "#ffffff", "/tmp/gradient.png")
        const pixels = GdkPixbuf.Pixbuf.new_from_file("/tmp/gradient.png").get_pixels()
        equal([pixels[0], pixels[pixels.length - 1]], [0, 255])
        resetOptions("")
    })

    test("locks, and opens again", async () => {
        forgetCalls()
        lock()
        await untilLocked()
        ok(await isLocked(), "Hyprland isn't locked")
        ok(await hyprlockLocks())
        equal((await pids()).length, 1)
        ok(exists(`${GLib.get_user_runtime_dir()}/ags-shell.locked`))
        // A second time does nothing.
        lock()
        await sleep(300)
        equal(calls().filter((c) => c.startsWith("hyprlock")).length, 1)
        await unlockHyprlock()
        await untilOpen()
        equal([await isLocked(), await pids()], [false, []])
        ok(!exists(`${GLib.get_user_runtime_dir()}/ags-shell.locked`))
    })

    test("locks first when the PC goes to sleep", async () => {
        for (const id of ["sleep", "hibernate"]) {
            forgetCalls()
            ok(runPower(id))
            await untilLocked()
            await called(`systemctl --no-ask-password ${id === "sleep" ? "suspend" : id}`)
            await signal(...LOGIND, "PrepareForSleep", "b", [GLib.Variant.new_boolean(false)])
            await unlockHyprlock()
            await untilOpen()
        }
        // Pointing at parts of the shell ends then.
        openPopup("settings")
        findFromSettings(() => "theme/all")
        await sleep(300)
        ok(app.get_windows().some((w) => w.name === "css-finder"))
        handleCommand(["lock"])
        await untilLocked()
        ok(!app.get_windows().some((w) => w.name === "css-finder"))
        await unlockHyprlock()
        await untilOpen()
    })

    test("its buttons work, and ask before they close your apps", async () => {
        mayLog("empty.desktop", "broken.desktop")
        lock()
        await untilLocked()
        const bar = await until(() => (lockBar()?.visible ? lockBar() : null), "no buttons")
        await sleep(300)
        for (const w of widgets(bar)) if (w.get_mapped()) pokeMouse(w)
        forgetCalls()
        for (const icon of ["skip_previous", "pause", "skip_next"]) if (textsIn(bar).includes(icon)) press(bar, icon)
        await called(/^player /)
        press(bar, "restart_alt")
        await sleep(100)
        ok(textsIn(bar).includes("Click again to restart"), textsIn(bar).join())
        ok(!calls().some((c) => c.includes("reboot")))
        await sleep(4200)
        ok(!textsIn(bar).includes("Click again to restart") || !calls().some((c) => c.includes("reboot")))
        press(bar, "switch_account")
        await until(() => textsIn(bar).some((t) => t.includes("guest")), () => textsIn(bar).join())
        equal((await otherSessions()).map((s) => [s.id, s.user]), [["c2", "guest"]])
        press(bar, all(bar, Gtk.Label, (l) => l.get_mapped() && l.label.includes("guest"))[0].label)
        await called("logind activate c2")
        press(bar, "Another user")
        await called("manager greeter")
        press(bar, "Log out")
        await sleep(100)
        ok(textsIn(bar).includes("Your apps will close. Click again"))
        press(bar, "Your apps will close. Click again")
        await called("logind end c1")
        press(bar, "switch_account")
        await sleep(300)
        await unlockHyprlock()
        await untilOpen()
        await until(() => !lockBar().visible)
    })

    test("a lock screen that crashes comes back, and looks simpler each time", async () => {
        mayLog("hyprlock ended without unlocking", "hyprlock:")
        lock()
        await untilLocked()
        let before = await pids()
        for (const [crash, isPlain] of [[1, false], [2, true]] as const) {
            await sh(["kill", "-9", ...before])
            await sleep(300)
            ok(await isLocked(), "it opened")
            for (let i = 0; i < 100 && ((await pids()).join() === before.join() || !(await pids()).length); i++) await sleep(100)
            before = await pids()
            equal(before.length, 1, `after crash ${crash}`)
            equal(conf().includes("cmd["), !isPlain)
            await sleep(1000)
        }
        ok(locked.peek())
        await unlockHyprlock()
        await untilOpen()
    })

    test("when it can't start, you hear about it", async () => {
        mayLog("hyprlock")
        writeText("/tmp/hyprlock-fails", "")
        lock()
        await until(() => notifications.peek().some((n) => n.summary === "Your screen is not locked"), "nothing was said", 15000)
        ok(!locked.peek() && !(await isLocked()))
        GLib.unlink("/tmp/hyprlock-fails")
        await until(() => !hyprlockActive())
    })

    test("a preview opens with any key, and becomes real when it has to", async () => {
        forgetCalls()
        previewLock()
        await untilLocked()
        ok(previewActive())
        has(calls().join("\n"), "--grace 60")
        lock()
        await until(() => !previewActive(), "it's still a preview", 15000)
        await sleep(1500)
        ok((await isLocked()) && locked.peek())
        ok(!calls().filter((c) => c.startsWith("hyprlock")).at(-1)!.includes("--grace"))
        await unlockHyprlock()
        await untilOpen()
    })

    test("locks before sleep, and when the system asks for it", async () => {
        await signal(...LOGIND, "PrepareForSleep", "b", [GLib.Variant.new_boolean(true)])
        await untilLocked()
        has(calls().filter((c) => c.startsWith("hyprlock")).at(-1), "--immediate-render")
        await signal(...LOGIND, "PrepareForSleep", "b", [GLib.Variant.new_boolean(false)])
        await signal(...session, "Unlock", "", [])
        await untilOpen()
        await signal(...session, "Lock", "", [])
        await untilLocked()
        await signal(...session, "Unlock", "", [])
        await untilOpen()
    })

    test("one that was there before the shell is looked after too", async () => {
        writeConfig()
        void sh(["setsid", "-f", "hyprlock", "-c", CONFIG])
        for (let i = 0; i < 100 && !(await isLocked()); i++) await sleep(100)
        await restoreLock()
        await untilLocked()
        await unlockHyprlock()
        await untilOpen()
    })

    test("your own hyprlock.conf is used when you want that", async () => {
        writeText(`${HOME}/.config/hypr/hyprlock.conf`, "background {\n    monitor =\n    color = rgba(101010ff)\n}\ninput-field {\n    monitor =\n}\n")
        settings.lock.ownConfig.set(true)
        forgetCalls()
        lock()
        await untilLocked()
        ok(ownLook.peek())
        ok(!calls().join().includes("-c "))
        ok(!lockBar().visible)
        await unlockHyprlock()
        await untilOpen()
        resetOptions("")
    })

    test("a style can draw the clock, and a new screen gets the lock screen too", async () => {
        const id = addStyle("Lock", ".lock-time { color: red; }")
        await sleep(200)
        lock()
        await untilLocked()
        ok((clockRoom.peek() ?? 0) > 20, String(clockRoom.peek()))
        await until(() => app.get_windows().some((w) => w.name === "lock-clock-T" && w.visible), "no clock")
        await sleep(200)
        // Another scale needs a config of its own for each screen.
        await unlockHyprlock()
        await untilOpen()
        removeStyle(id)
        settings.lock.screen.set("T")
        lock()
        await untilLocked()
        ok(!isOutdated())
        settings.lock.screen.set("")
        await unlockHyprlock()
        await untilOpen()
        await dsp.focusWorkspace(1)
        ok(hstate.peek().monitors.length)
    })

    test("desktops that can be started", () => {
        mayLog("empty.desktop", "broken.desktop")
        const found = findDesktops()
        equal(found[0].id, "hyprland")
        const other = found.find((d) => d.id === "other")!
        equal([other.name, other.command, other.desktopNames, other.type], ["Other desktop", ["/bin/true", "--flag"], "Other:GNOME", "wayland"])
        for (const id of ["hidden", "gone", "empty", "broken"]) ok(!found.some((d) => d.id === id), id)
    })

    test("the login screen is installed, gets the look, and is removed again", async () => {
        const config = "/tmp/login/etc/greetd/config.toml"
        const before = readText(config)
        const status = async () => (await sh([LOGIN_SETUP, "status"])).trim()
        equal(await status(), "off")
        await refreshLoginState()
        openPopup("settings", "lock")
        await sleep(500)
        forgetCalls()
        press(windowOf("settings"), "Turn on")
        await called(/^(kitty|foot) .*setup.sh.* install/)
        closePopup("settings")
        mayLog("empty.desktop", "broken.desktop")
        await sh(["sh", "-c", `${LOGIN_SETUP} install >/tmp/login-install.log 2>&1`])
        has(readText(config), 'command = "/tmp/login/share/ags-login/start.sh"')
        has(readText(config), "[terminal]\nvt = 1")
        equal(await status(), "restart")
        // Times are compared in seconds.
        await sleep(1500)
        await sh(["sh", "-c", "setsid -f greetd 1000 >/dev/null 2>&1"])
        equal(await status(), "on")
        settings.lock.picture.set(`${SRC}/assets/themes/midnight/pictures/midnight.jpg`)
        // A font that only you have, and one that came with your theme
        await sh(["mkdir", "-p", `${HOME}/.local/share/fonts`])
        const font = await makeFont(`${HOME}/.local/share/fonts/mine.ttf`, "Q")
        await sh(["fc-cache", "-f"])
        settings.lock.clockFont.set(font)
        await saveTheme("With font", false, false)
        await refreshLoginState()
        equal(loginState.peek(), "on")
        const look = "/var/lib/ags-login/look"
        await until(() => exists(`${look}/env`), "the login screen got nothing", 8000)
        await until(() => exists(`${look}/fonts/mine.ttf`), "the font is missing", 8000)
        const given = JSON.parse(readText(`${look}/ags-shell/settings.json`)!)
        equal(given["lock.picture"], `${look}/picture`)
        ok(Object.keys(given).every((key) => /^(lock|theme|animations|bar\.items)/.test(key)) && !("lock.face" in given), "too much was copied")
        has(readText(`${look}/hyprland`), /monitor=T [\d.]+ 0/)
        ok(exists(`${look}/picture`) && !exists(`${look}/faces/${GLib.get_user_name()}`))
        // You, the graphics card, and nothing of what isn't used anymore
        settings.lock.face.set(`${SRC}/assets/themes/forest/pictures/forest.jpg`)
        GLib.setenv("AQ_DRM_DEVICES", "/dev/dri/card1", true)
        settings.lock.clockFont.set("")
        settings.lock.picture.set("")
        await until(() => exists(`${look}/faces/${GLib.get_user_name()}`) && !exists(`${look}/fonts/mine.ttf`), "your picture is missing, or the old font stayed", 8000)
        await until(() => readText(`${look}/env`)?.includes("AQ_DRM_DEVICES=/dev/dri/card1"), "no graphics card", 8000)
        ok(!exists(`${look}/picture`), "everybody can still read the picture that isn't used anymore")
        equal(JSON.parse(readText(`${look}/ags-shell/settings.json`)!)["lock.picture"], "")
        settings.lock.face.set("")
        GLib.unsetenv("AQ_DRM_DEVICES")
        settings.lock.clockFont.set(font)
        await until(() => !exists(`${look}/faces/${GLib.get_user_name()}`) && exists(`${look}/fonts/mine.ttf`), "the old picture of you stayed", 8000)
        // Another desktop for the next login
        lock()
        await untilLocked()
        const bar = lockBar()
        await sleep(300)
        // The lock screen gets fonts of themes too.
        has(readText(`${CACHE_DIR}/fonts.conf`), "theme-fonts")
        press(bar, "switch_account")
        await until(() => textsIn(bar).includes("Log out and start Other desktop"), () => textsIn(bar).join())
        press(bar, "Log out and start Other desktop")
        await sleep(100)
        forgetCalls()
        press(bar, "Your apps will close. Click again")
        await called("logind end c1")
        equal(JSON.parse(readText(`${look}/next.json`)!).desktop, "other")
        await unlockHyprlock()
        await untilOpen()
        await sh(["sh", "-c", `${LOGIN_SETUP} remove >>/tmp/login-install.log 2>&1`])
        equal(readText(config), before)
        equal(await status(), "off")
        resetOptions("")
    }, 120)
})
