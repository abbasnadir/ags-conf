// Wallpapers together with themes: what is saved in one, what “From wallpaper” does, and what is asked before a change is lost.
import GLib from "gi://GLib"
import { Gtk } from "ags/gtk4"
import { CONFIG_DIR, exists, HOME, writeText } from "../../shared/lib/util"
import { palette } from "../../shared/services/look/palette"
import { setMode, setSeed } from "../../shared/services/look/theme"
import { activeTheme, FROM_WALLPAPER } from "../../shared/services/look/themes/active-theme"
import * as files from "../../shared/services/look/themes/theme-files"
import { folderThemes, refreshThemes, themeChanges, themeIn } from "../../shared/services/look/themes/theme-folders"
import { discardChanges, hasChanges, undoLook, useTheme } from "../../shared/services/look/themes/theme-in-use"
import { randomWallpaper, setWallpaper, shownWallpaper } from "../../shared/services/look/wallpaper"
import { closePopup, openPopup, popupOpen } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { baseValue, resetOptions } from "../../shared/settings/store"
import { goTo } from "../../windows/settings/nav"
import * as own from "../../windows/settings/pages/theme/own-themes"
import { choose, front, open, told, untilTold } from "../customize"
import { all, area, button, equal, fails, has, mayLog, ok, press, sleep, test, textsIn, until, windowOf } from "../lib"

const { current, perMode, every } = settings.wallpaper
const { theme } = settings
const FOREST = `${HOME}/Pictures/Wallpaper/forest.jpg`
const MIDNIGHT = `${HOME}/Pictures/Wallpaper/midnight.jpg`
const win = () => windowOf("settings")
const nameNow = () => GLib.path_get_basename(current.peek())
/** Steps of "Undo" are apart. */
const later = () => sleep(80)
const colors = () => JSON.stringify(palette.peek())
/** Until the colors stay the same for a while */
async function settled() {
    for (let before = ""; before !== colors(); await sleep(1200)) before = colors()
    return colors()
}
async function answerName(title: string, name: string) {
    await until(() => textsIn(front()).includes(title), `nobody asked “${title}”`)
    all(front(), Gtk.Entry)[0].text = name
    press(front(), "Save")
}
const clean = async () => {
    useTheme(FROM_WALLPAPER)
    // The colors are still made from the picture of a theme otherwise, while that is deleted.
    setWallpaper(FOREST)
    for (const one of [...folderThemes.peek(), ...themeChanges.peek()]) await files.deleteTheme(one)
    resetOptions("")
    setMode("dark")
}

area("theme-wallpapers", () => {
    test("“From wallpaper” keeps the picture that you see", async () => {
        open()
        goTo("theme")
        setWallpaper(MIDNIGHT)
        own.pickTheme("Forest")
        await later()
        const shown = current.peek()
        ok(shown !== MIDNIGHT)
        own.pickTheme(FROM_WALLPAPER)
        equal([current.peek(), theme.source.peek(), hasChanges.peek()], [shown, "wallpaper", false])
        await later()
        // A new one is in use at once, with nothing to save.
        setWallpaper(FOREST)
        theme.scheme.set("scheme-vibrant")
        ok(!hasChanges.peek())
        equal(baseValue("wallpaper.current"), FOREST)
        await later()
        own.pickTheme("Nord")
        ok(nameNow() !== "forest.jpg" && theme.scheme.peek() === "scheme-tonal-spot")
        undoLook()
        equal([current.peek(), activeTheme.peek().id, theme.scheme.peek()], [FOREST, FROM_WALLPAPER, "scheme-vibrant"])
        await clean()
    })

    test("nothing can be saved in it, only in a new theme", async () => {
        own.pickTheme(FROM_WALLPAPER)
        setWallpaper(FOREST)
        await later()
        theme.roundness.set(0.3)
        await sleep(200)
        ok(!textsIn(win()).includes("CSS and files of “From wallpaper”"))
        press(win(), "Save as a new theme…")
        await answerName("Save as a new theme", "Round")
        await untilTold("“Round” is one of your themes now")
        equal([activeTheme.peek().id, theme.roundness.peek(), theme.source.peek(), nameNow()], ["themes/Round", 0.3, "color", "forest.jpg"])
        equal(themeChanges.peek(), [])
        await fails(() => files.editableFolder(FROM_WALLPAPER), "Make a copy")
        goTo(`theme/${FROM_WALLPAPER}`)
        await sleep(200)
        ok(textsIn(win()).includes("This theme doesn't exist anymore"))
        goTo("theme")
        own.pickTheme(FROM_WALLPAPER)
        equal([theme.roundness.peek(), nameNow()], [1, "forest.jpg"])
        // A color that you picked stays.
        setSeed("#12ab34")
        await files.saveTheme("Green", false, false)
        equal(themeIn("themes/Green")!.look["theme.seed"], "#12ab34")
        await clean()
    })

    test("a copy of it is a theme like all others", async () => {
        own.pickTheme(FROM_WALLPAPER)
        setWallpaper(FOREST)
        const before = await settled()
        setMode("light")
        const light = await settled()
        setMode("dark")
        await sleep(300)
        press(win(), "Copy From wallpaper")
        await answerName("Copy “From wallpaper”", "Mine")
        await untilTold("“Mine” is one of your themes now")
        equal([activeTheme.peek().id, theme.source.peek(), nameNow()], ["themes/Mine", "color", "forest.jpg"])
        equal(await settled(), before)
        // The colors stay with another wallpaper.
        setWallpaper(MIDNIGHT)
        equal(await settled(), before)
        setMode("light")
        equal(await settled(), light)
        setMode("dark")
        await own.saveMine()
        own.pickTheme("Forest")
        own.pickTheme("themes/Mine")
        equal([nameNow(), await settled()], ["midnight.jpg", before])
        await clean()
    })

    test("each kind of theme keeps the wallpaper that was saved in it", async () => {
        await files.copyTheme("Forest", "Copy")
        setWallpaper(FOREST)
        await files.saveTheme("Plain", false, false)
        for (const id of ["Nord", "themes/Copy", "themes/Plain"]) {
            own.pickTheme(id)
            for (const picture of [MIDNIGHT, FOREST, MIDNIGHT]) {
                const name = GLib.path_get_basename(picture)
                setWallpaper(picture)
                await sleep(100)
                // It can be the same picture that the theme has already.
                if (hasChanges.peek()) await own.saveMine()
                ok(!hasChanges.peek(), `${id} isn't saved`)
                equal(nameNow(), name, id)
                own.pickTheme("Gruvbox")
                equal(hasChanges.peek(), false)
                own.pickTheme(id)
                equal(nameNow(), name, `${id} again`)
                setMode("light")
                equal(nameNow(), name, `${id} in light`)
                setMode("dark")
                refreshThemes()
                equal(nameNow(), name, `${id} after its files were read again`)
            }
        }
        // Only for one mode
        perMode.set(true)
        for (const id of ["Nord", "themes/Copy"]) {
            own.pickTheme(id)
            setMode("light")
            setWallpaper(FOREST)
            await own.saveMine()
            equal(nameNow(), "forest.jpg", `${id} in light`)
            setMode("dark")
            equal(nameNow(), "midnight.jpg", `${id} in dark`)
            own.pickTheme("Gruvbox")
            own.pickTheme(id)
            equal(nameNow(), "midnight.jpg", `${id} in dark again`)
            setMode("light")
            equal(nameNow(), "forest.jpg", `${id} in light again`)
            setMode("dark")
        }
        await clean()
    })

    test("another theme asks before your changes are lost", async () => {
        own.pickTheme("Forest")
        const original = current.peek()
        await later()
        setWallpaper(MIDNIGHT)
        await later()
        own.pickTheme("Nord")
        await until(() => textsIn(front()).includes("You changed “Forest”"))
        press(front(), "Cancel")
        equal([activeTheme.peek().id, current.peek()], ["Forest", MIDNIGHT])
        own.pickTheme("Nord")
        await choose("Don't save")
        equal(activeTheme.peek().id, "Nord")
        await later()
        undoLook()
        equal([activeTheme.peek().id, current.peek()], ["Forest", MIDNIGHT])
        own.pickTheme("Nord")
        await choose("Save the changes")
        await until(() => activeTheme.peek().id === "Nord")
        own.pickTheme("Forest")
        equal(nameNow(), "midnight.jpg")
        ok(current.peek() !== original && !hasChanges.peek())
        // The one from the wallpaper asks for a name.
        own.pickTheme(FROM_WALLPAPER)
        theme.roundness.set(0.2)
        own.pickTheme("Nord")
        await choose("Save it as a new theme")
        await answerName("Save as a new theme", "Other")
        await until(() => activeTheme.peek().id === "Nord")
        equal(themeIn("themes/Other")!.look["theme.roundness"], 0.2)
        await clean()
    })

    test("sharing and copying ask about changes too", async () => {
        await files.copyTheme("Forest", "Copy")
        own.pickTheme("themes/Copy")
        goTo("theme/themes/Copy")
        await sleep(300)
        theme.roundness.set(0.4)
        press(win(), "Copy…")
        await choose("Save the changes")
        await answerName("Copy “Copy”", "Second")
        await until(() => themeIn("themes/Second"), "there is no copy")
        equal(themeIn("themes/Second")!.look["theme.roundness"], 0.4)
        await later()
        theme.roundness.set(0.6)
        own.shareTheme(themeIn("themes/Copy")!)
        await choose("Share without them")
        await until(() => textsIn(front()).includes("Share “Copy”"))
        press(front(), "Cancel")
        ok(hasChanges.peek())
        own.shareTheme(themeIn("themes/Second")!)
        await until(() => textsIn(front()).includes("Share “Second”"))
        press(front(), "Cancel")
        goTo("theme")
        await clean()
    })

    test("a wallpaper that came by itself isn't saved, but one that you pick is", async () => {
        own.pickTheme("Forest")
        every.set("15")
        writeText(`${HOME}/.cache/ags-shell/wallpaper-changed`, "1")
        const before = current.peek()
        await until(() => current.peek() !== before, "it is still the same", 70000)
        ok(!hasChanges.peek(), "it counts as a change")
        setWallpaper(current.peek())
        ok(hasChanges.peek(), "the same one can't be picked")
        discardChanges()
        randomWallpaper()
        ok(hasChanges.peek(), "a random one that you asked for isn't a change")
        setWallpaper(MIDNIGHT)
        await own.saveMine()
        equal(hasChanges.peek(), false)
        own.pickTheme("Nord")
        own.pickTheme("Forest")
        equal(nameNow(), "midnight.jpg")
        await clean()
    }, 90)

    test("the wallpaper window can save it too", async () => {
        own.pickTheme("Nord")
        await later()
        closePopup("settings")
        openPopup("wallpaper")
        await sleep(600)
        const picker = () => windowOf("wallpaper")
        ok(!textsIn(picker()).includes("Save"))
        setWallpaper(MIDNIGHT)
        await sleep(200)
        has(textsIn(picker()).join(), "Changes to “Nord” aren't saved")
        press(picker(), "Save")
        await until(() => !hasChanges.peek(), "it isn't saved")
        await sleep(200)
        ok(!popupOpen("settings").peek() && themeChanges.peek().length === 1)
        // The theme has a copy now, which is still the same picture in the list.
        ok(current.peek().startsWith(CONFIG_DIR))
        equal(shownWallpaper.peek(), MIDNIGHT)
        ok(button(picker(), "midnight.jpg").has_css_class("active"))
        setWallpaper(FOREST)
        await sleep(200)
        press(picker(), "Undo")
        equal(nameNow(), "midnight.jpg")
        useTheme(FROM_WALLPAPER)
        await later()
        theme.roundness.set(0.2)
        await sleep(200)
        press(picker(), "Save")
        await answerName("Save as a new theme", "From here")
        await untilTold("“From here” is one of your themes now")
        await clean()
    })

    test("a theme without its picture keeps the one on the screen", async () => {
        mayLog("matugen failed", "averageColor")
        setWallpaper(FOREST)
        await files.saveTheme("Lost", false, false)
        own.pickTheme("themes/Lost")
        GLib.unlink(`${CONFIG_DIR}/themes/Lost/pictures/forest.jpg`)
        own.pickTheme("Nord")
        const shown = current.peek()
        refreshThemes()
        own.pickTheme("themes/Lost")
        await sleep(200)
        if (front() !== win()) own.refuseTheme()
        equal(current.peek(), shown)
        // Also when the theme in use is deleted
        await files.saveTheme("Gone", false, false)
        own.pickTheme("themes/Gone")
        const name = nameNow()
        await own.removeTheme(themeIn("themes/Gone")!)
        await sleep(200)
        equal(activeTheme.peek().id, FROM_WALLPAPER)
        ok(exists(current.peek()), current.peek())
        has(current.peek(), name.replace(/\.\w+$/, ""))
        has(told(), "Gone")
        await clean()
        closePopup("settings")
    })
})
