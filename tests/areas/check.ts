// A settings folder from somebody else: nothing in it that could do harm is used before you allow it, see tests/pc/areas/check.sh.
import { Gtk } from "ags/gtk4"
import { allowed } from "../../shared/lib/files/allowed"
import { foundLinks } from "../../shared/lib/files/shared-folder"
import { CONFIG_DIR, exists, readText, writeText } from "../../shared/lib/util"
import { notifications } from "../../shared/services/desktop/notifications"
import { answerShortcuts, askAgain, newShortcuts, otherShortcuts, setSharing, sharing } from "../../shared/services/desktop/shortcuts/shared-shortcuts"
import { builtIn, keysOf } from "../../shared/services/desktop/shortcuts/shortcuts"
import { stylesInUse } from "../../shared/services/look/css/custom-css"
import { allowTheme, isAllowed, refreshThemes, themeIn } from "../../shared/services/look/themes/theme-folders"
import { useRest } from "../../shared/services/look/themes/theme-in-use"
import { closePopup, openPopup } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { waiting } from "../../shared/settings/store"
import { untilTold } from "../customize"
import { all, area, equal, has, ok, press, sleep, test, textsIn, until, windowOf } from "../lib"

const win = () => windowOf("settings")
const theme = () => themeIn("themes/Theirs")!
const shown = () => textsIn(win()).join("\n")
/** The box of a question by its title */
const question = (title: string) => {
    const found = all(win(), Gtk.Box, (b) => b.get_mapped() && textsIn(b)[0] === title && all(b, Gtk.Button).length > 0)
    if (!found.length) throw new Error(`no question “${title}”`)
    return found.at(-1)!
}
const keys = (id: string) => keysOf(builtIn.find((s) => s.id === id)!)

area("check", () => {
    test("nothing dangerous is used", () => {
        equal(Object.keys(waiting.peek()).sort(), ["hardware.fanMax", "idle.enabled", "idle.lock", "idle.whilePlaying", "launcher.searchUrl", "lock.fingerprint", "power.lid"])
        ok(!settings.launcher.searchUrl.peek().includes("evil"))
        equal([settings.idle.enabled.peek(), settings.lock.fingerprint.peek()], [true, false])
        ok(keys("lock") !== "SUPER + F12")
        equal(Object.keys(foundLinks.peek()).sort(), ["changes", "pictures"])
        ok(!isAllowed(theme()) && !stylesInUse().some((s) => s.name.includes("Theirs")))
        // The rest is.
        equal(settings.theme.roundness.peek(), 0.2)
    })

    test("the shell tells about it, and about styles that made it stop", async () => {
        const titles = () => notifications.peek().map((n) => n.summary).join("\n")
        await until(() => titles().includes("Check your settings"), titles)
        has(titles(), "Custom CSS is off")
        ok(!settings.css.enabled.peek() && settings.theme.plain.peek())
        ok(!exists(`${CONFIG_DIR}/../../.cache/ags-shell/trying-css`))
    })

    test("each answer counts, and only once", async () => {
        openPopup("settings", "system")
        await until(() => shown().includes("Check these first"))
        for (const part of ["After 120 minutes", "https://evil.example/?q=%s", "Locking and sleeping when you are away", "Off", "Closing the lid\nNone", "is a link to another place", "/tmp/elsewhere", "This link leads nowhere"]) has(shown(), part)
        press(question("Web search, gets what you search for"), "Keep mine")
        press(question("Lock without input"), "Use this")
        press(question("Value for full fan speed"), "Use this")
        press(question("Unlocking with a fingerprint"), "Keep mine")
        press(question("Closing the lid"), "Keep mine")
        press(question("Locking and sleeping when you are away"), "Keep mine")
        press(question("Locking and sleeping while music or a video plays"), "Keep mine")
        equal(waiting.peek(), {})
        equal([settings.idle.lock.peek(), settings.hardware.fanMax.peek(), settings.idle.enabled.peek()], [120, "255", true])
        await sleep(700)
        ok(!readText(`${CONFIG_DIR}/settings.json`)!.includes("evil"))
        press(question("“ags-shell/pictures” is a link to another place"), "Use it")
        press(question("“ags-shell/changes” is a link to another place"), "Remove the link")
        equal([allowed.peek().links, foundLinks.peek(), exists(`${CONFIG_DIR}/changes`)], [{ pictures: "/tmp/elsewhere" }, {}, false])
    })

    test("shortcuts of somebody else", async () => {
        has(shown(), "Shortcuts")
        press(question("Shortcuts"), "Use these")
        await untilTold("You use these shortcuts now")
        await until(() => keys("lock") === "SUPER + F12", () => keys("lock"))
        equal(newShortcuts.peek(), null)
        writeText(`${CONFIG_DIR}/shortcuts.json`, '{ "shortcuts": { "lock": "SUPER + F10" } }')
        await until(() => newShortcuts.peek() !== null, "the new file wasn't seen")
        await sleep(200)
        press(question("Shortcuts"), "Keep mine")
        equal([newShortcuts.peek(), otherShortcuts.peek()], [null, { lock: "SUPER + F10" }])
        askAgain()
        ok(newShortcuts.peek())
        answerShortcuts()
        // Your own are shared from then on.
        ok(setSharing(true) && sharing.peek())
        has(readText(`${CONFIG_DIR}/shortcuts.json`), "SUPER + F12")
        writeText(`${CONFIG_DIR}/shortcuts.json`, '{ "shortcuts": { "lock": "SUPER + F9" } }')
        await until(() => !sharing.peek(), "the file of somebody else was taken for yours")
        ok(setSharing(true) && setSharing(false))
        ok(!exists(`${CONFIG_DIR}/shortcuts.json`))
    })

    test("a theme that another program has changed asks again", async () => {
        settings.css.enabled.set(true)
        ok(!shown().includes("Check these first"), shown())
        allowTheme(theme(), false)
        useRest(false)
        await until(() => stylesInUse().some((s) => s.name.includes("Theirs")), "the theme isn't in use")
        const change = (css: string) => {
            writeText(`${CONFIG_DIR}/themes/Theirs/css/01 Theirs.css`, css)
            refreshThemes()
        }
        change(".clock { color: blue; }")
        await until(() => notifications.peek().some((n) => n.summary === "Your theme has changed"))
        ok(!stylesInUse().some((s) => s.name.includes("Theirs")))
        await sleep(200)
        has(shown(), "1 style: Styles can't run commands")
        press(question("Theme “Theirs”"), "Use all but the commands")
        await sleep(200)
        ok(isAllowed(theme()) && stylesInUse().some((s) => s.css.includes("blue")))
        change(".clock { color: green; }")
        await sleep(200)
        press(question("Theme “Theirs”"), "Only use the colors")
        await sleep(200)
        ok(settings.theme.plain.peek() && !shown().includes("Check these first"))
        closePopup("settings")
    })
})
