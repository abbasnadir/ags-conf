// Wallpapers: the folder, showing them, and what happens when the file changes.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { CONFIG_DIR, HOME, readText, sh, writeText } from "../../shared/lib/util"
import * as wallpaper from "../../shared/services/look/wallpaper"
import { notifications } from "../../shared/services/desktop/notifications"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { closePopup, openPopup } from "../../shared/services/popups"
import { area, called, calls, equal, forgetCalls, has, ok, sleep, test, until, windowOf } from "../lib"
import { crawl } from "../screens"

const DIR = `${HOME}/Pictures/Wallpaper`
const { current } = settings.wallpaper
const copy = (from: string, to: string) => Gio.File.new_for_path(from).copy(Gio.File.new_for_path(to), Gio.FileCopyFlags.OVERWRITE, null, null)
const notices = () => notifications.peek().map((n) => n.summary)
/** With a daemon that is there already */
const shown = (file: string) => called(new RegExp(`^awww img ${file}`), 8000)

area("wallpaper", () => {
    test("finds the pictures of the folder first, then those of themes", () => {
        const all = wallpaper.refreshWallpapers()
        equal(all.slice(0, 2), [`${DIR}/forest.jpg`, `${DIR}/midnight.jpg`])
        ok(all.length > 2 && all.every((f) => /\.(jpg|png|webp)$/.test(f)))
    })

    test("shows one in the way that was picked", async () => {
        forgetCalls()
        wallpaper.setWallpaper(`${DIR}/forest.jpg`)
        has(await shown(`${DIR}/forest.jpg`), "--resize crop")
        forgetCalls()
        settings.wallpaper.fit.set("fit")
        has(await shown(`${DIR}/forest.jpg`), "--resize fit")
        forgetCalls()
        // The same once more, because it can be another picture now
        wallpaper.setWallpaper(`${DIR}/forest.jpg`)
        await shown(`${DIR}/forest.jpg`)
        wallpaper.setWallpaper(`${DIR}/gone.jpg`)
        equal(current.peek(), `${DIR}/forest.jpg`)
        await until(() => notices().includes("Wallpaper not found"))
        wallpaper.randomWallpaper()
        ok(current.peek() !== `${DIR}/forest.jpg`)
    })

    test("follows a picture that gets another name or is drawn over", async () => {
        copy(`${DIR}/midnight.jpg`, `${DIR}/my one's.jpg`)
        await until(() => wallpaper.wallpapers.peek().includes(`${DIR}/my one's.jpg`))
        wallpaper.setWallpaper(`${DIR}/my one's.jpg`)
        await shown(`${DIR}/my one's.jpg`)
        GLib.rename(`${DIR}/my one's.jpg`, `${DIR}/renamed.jpg`)
        await until(() => current.peek() === `${DIR}/renamed.jpg`, current.peek())
        await sleep(600)
        forgetCalls()
        copy(`${DIR}/forest.jpg`, `${DIR}/renamed.jpg`)
        await shown(`${DIR}/renamed.jpg`)
    })

    test("shows another one when it is deleted", async () => {
        await sleep(1500)
        // First there is still the copy of it that themes use.
        GLib.unlink(`${DIR}/renamed.jpg`)
        await until(() => current.peek().startsWith(`${CONFIG_DIR}/pictures/renamed-`), current.peek())
        await sleep(1500)
        wallpaper.setWallpaper(`${DIR}/midnight.jpg`)
        await sleep(4000)
        await sh(["bash", "-c", `mv ${DIR}/midnight.jpg /tmp/; rm -f ${CONFIG_DIR}/pictures/midnight*`])
        await until(() => current.peek() === `${DIR}/forest.jpg`, current.peek())
        await until(() => notices().includes("Your wallpaper is gone"), notices().join())
        equal(current.peek(), `${DIR}/forest.jpg`)
    })

    test("another folder can be picked", async () => {
        await sh(["mkdir", "-p", `${HOME}/Other`])
        copy(`${DIR}/forest.jpg`, `${HOME}/Other/b10.jpg`)
        copy(`${DIR}/forest.jpg`, `${HOME}/Other/b9.jpg`)
        writeText(`${HOME}/Other/notes.txt`, "no picture")
        settings.wallpaper.directory.set("~/Other")
        equal(wallpaper.wallpapers.peek().slice(0, 2), [`${HOME}/Other/b9.jpg`, `${HOME}/Other/b10.jpg`])
        resetOptions("wallpaper.directory")
    })

    test("changes by itself after some time", async () => {
        // It looks once a minute, so the last change only has to be long ago.
        settings.wallpaper.every.set("15")
        ok(Number(readText(`${HOME}/.cache/ags-shell/wallpaper-changed`)) > 0)
        writeText(`${HOME}/.cache/ags-shell/wallpaper-changed`, "1")
        const before = current.peek()
        await until(() => current.peek() !== before, "it is still the same", 70000)
        resetOptions("wallpaper.every")
    }, 80)

    test("every control of the wallpaper window", async () => {
        openPopup("wallpaper")
        await sleep(500)
        const { used } = await crawl({
            root: () => {
                openPopup("wallpaper")
                return windowOf("wallpaper")
            },
            most: 60,
        })
        ok(used > 2, String(used))
        closePopup("wallpaper")
        ok(calls().length > 0)
    })
})
