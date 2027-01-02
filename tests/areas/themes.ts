// Themes: saving, changing, copying, sharing, adding and updating them, and what has to be allowed first.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { allowed } from "../../shared/lib/files/allowed"
import { CONFIG_DIR, exists, HOME, readText, sh, writeText } from "../../shared/lib/util"
import { activeTheme, FROM_WALLPAPER, themeWithId } from "../../shared/services/look/themes/active-theme"
import * as css from "../../shared/services/look/css/custom-css"
import { READY_THEMES } from "../../shared/services/look/themes/ready-themes"
import { setColor } from "../../shared/services/look/theme"
import * as sharing from "../../shared/services/look/themes/theme-sharing"
import * as files from "../../shared/services/look/themes/theme-files"
import { allowTheme, canEdit, changeTheme, folderThemes, isAllowed, refreshThemes, themeChanges, themeIn } from "../../shared/services/look/themes/theme-folders"
import { familiesOf } from "../../shared/services/look/themes/theme-fonts"
import { discardChanges, hasChanges, useTheme } from "../../shared/services/look/themes/theme-in-use"
import { closePopup } from "../../shared/services/popups"
import { savedCommands } from "../../shared/settings/commands"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { goTo } from "../../windows/settings/nav"
import * as own from "../../windows/settings/pages/theme/own-themes"
import { choose, front, here, open, pickFor, row, told, untilTold } from "../customize"
import { all, area, button, equal, fails, has, makeFont, mayLog, ok, press, sleep, test, textsIn, until, windowOf } from "../lib"

const LEAVES = `${SRC}/assets/themes/panda/pictures/leaves-2.png`
const win = () => windowOf("settings")
const folder = (place: string) => `${CONFIG_DIR}/${place}`
const json = (path: string) => JSON.parse(readText(path)!)
/** The theme file that somebody shared, with something changed in it */
function change(from: string, to: string, edit: (all: any, file: (name: string, text: string) => void) => void) {
    const all = json(from)
    edit(all, (name, text) => (all.files[name] = GLib.base64_encode(new TextEncoder().encode(text))))
    writeText(to, JSON.stringify(all))
    return to
}
const text = (all: any, name: string) => new TextDecoder().decode(GLib.base64_decode(all.files[name]))

area("themes", () => {
    test("the current look becomes a theme with all that it needs", async () => {
        open()
        goTo("theme")
        await sleep(300)
        savedCommands.set({ "item:clock:middle": { run: `satty ${HOME}/x` } })
        css.addStyle("Mine", ".clock { color: red; }")
        settings.theme.roundness.set(0.5)
        settings.wallpaper.current.set(`${HOME}/Pictures/Wallpaper/forest.jpg`)
        settings.theme.surfaces.set({ sidebar: { image: LEAVES } } as never)
        settings.theme.font.set("Adwaita Sans")
        await sleep(300)
        for (const title of ["Save your CSS for all themes too", "Save the commands of bar items too"]) all(row(title), Gtk.Switch)[0].active = true
        const entry = all(win(), Gtk.Entry, (e) => e.get_mapped() && e.placeholderText === "Name")[0]
        press(row("Save the current look as a new theme"), "Save")
        ok(!folderThemes.peek().length, "a theme without a name")
        entry.text = "../My / look"
        entry.emit("activate")
        await untilTold("is one of your themes now")
        const theme = folderThemes.peek()[0]
        equal(theme.name, "-My - look")
        equal(activeTheme.peek().id, theme.place)
        equal(theme.css, ["css/01 Mine.css"])
        ok(theme.pictures.includes("pictures/forest.jpg") && theme.pictures.includes("pictures/leaves-2.png"), String(theme.pictures))
        ok(theme.fonts.length > 0, "no fonts")
        equal(theme.commands, { "item:clock:middle": `satty ${HOME}/x` })
        equal([theme.look["theme.roundness"], settings.theme.roundness.peek()], [0.5, 0.5])
        has(readText(`${folder(theme.place)}/attribution.txt`), /\w/)
        ok(!hasChanges.peek())
        css.removeStyle("own/Mine.css")
        savedCommands.set({})
        useTheme(FROM_WALLPAPER)
        equal(settings.theme.roundness.peek(), 1)
        await own.removeTheme(theme)
        equal(folderThemes.peek(), [])
        has(told(), "is in the trash")
        resetOptions("")
    })

    test("changes to a ready-made theme are saved next to it, and can be taken out", async () => {
        own.pickTheme("Panda")
        await sleep(200)
        equal(settings.theme.style.peek(), "panda")
        settings.theme.roundness.set(0.3)
        setColor("primary", "#ff0000")
        settings.wallpaper.current.set(`${HOME}/Pictures/Wallpaper/midnight.jpg`)
        settings.theme.font.set("Adwaita Sans")
        await sleep(200)
        press(win(), "Save")
        await untilTold("has your changes now")
        const saved = themeChanges.peek().find((t) => t.name === "panda")!
        equal(saved.look["theme.roundness"], 0.3)
        ok(saved.pictures.includes("pictures/midnight.jpg") && saved.fonts.length)
        ok(JSON.stringify(saved.versions).includes("#ff0000"))
        equal(settings.theme.roundness.peek(), 0.3)
        // A copy has both
        own.editTheme("Panda")
        await choose("Make a copy to edit")
        await until(() => textsIn(front()).includes("Copy “Panda”"))
        press(front(), "Save")
        await untilTold("“My Panda” is one of your themes now")
        const copy = themeIn("themes/My Panda")!
        equal([copy.look["theme.roundness"], copy.original?.from, activeTheme.peek().id], [0.3, "panda", "themes/My Panda"])
        ok(copy.css.includes("style.css") && copy.pictures.length > saved.pictures.length)
        equal(here(), "theme/themes/My Panda")
        own.editTheme("themes/My Panda")
        own.editTheme("Panda")
        await choose("Change “Panda” itself")
        await sleep(200)
        equal(here(), "theme/Panda")
        own.pickTheme("Panda")
        await sleep(200)
        press(win(), "Reset to original…")
        await choose("Move everything I saved in it to the trash")
        await untilTold("is like the original again")
        equal(themeChanges.peek(), [])
        equal(settings.theme.roundness.peek(), 1)
        // Nothing that isn't there is saved.
        settings.lock.picture.set("/tmp/missing.png")
        const { problems } = await files.saveChanges({ look: { "lock.picture": "/tmp/missing.png" } })
        has(problems.join(), "can't be copied")
        await files.deleteTheme(themeChanges.peek()[0])
        resetOptions("")
    })

    test("pictures and fonts of a theme are added and removed", async () => {
        const place = "themes/My Panda"
        goTo(`theme/${place}`)
        await sleep(300)
        press(row("Add a file"), "Choose a file…")
        await pickFor(LEAVES)
        ok(themeIn(place)!.pictures.length)
        await sh(["cp", `${SRC}/assets/themes/forest/pictures/forest.jpg`, "/tmp/Ünused pic!.jpg"])
        equal(await own.addThemePicture(place, "/tmp/Ünused pic!.jpg"), "pictures/Ünused pic-.jpg")
        equal(await own.addThemePicture(place, "/etc/passwd"), null)
        has(told(), "can't use this picture")
        const theme = () => themeIn(place)!
        for (const name of theme().pictures) typeof files.pictureUse(theme(), name)
        const used = theme().pictures.find((name) => files.pictureUse(theme(), name))!
        await own.removeThemeFile(theme(), used)
        ok(theme().pictures.includes(used) && /uses|on your screen/.test(told()), told())
        await sleep(200)
        press(win(), "Delete Ünused pic-.jpg")
        await untilTold("is in the trash")
        ok(!theme().pictures.includes("pictures/Ünused pic-.jpg"))

        const font = await makeFont("/tmp/new.ttf", "Q")
        press(row("Add a font"), "Choose a file…")
        await pickFor("/tmp/new.ttf")
        await until(() => theme().fonts.includes("fonts/new.ttf"), "the font isn't there")
        equal(await familiesOf(`${folder(place)}/fonts/new.ttf`), [font])
        writeText("/tmp/fake.ttf", "nothing")
        void own.addThemeFont(place)
        await pickFor("/tmp/fake.ttf")
        await untilTold("can't use this font")
        void own.addThemeFont(place)
        await pickFor(null)
        own.pickTheme(place)
        settings.theme.font.set(font)
        await own.removeThemeFile(theme(), "fonts/new.ttf")
        has(told(), "is the font of this theme or of the shell")
        settings.theme.font.set("")
        const id = (await own.addStyleTo(place, "With font", `.clock { font-family: "${font}"; }`))!
        await own.removeThemeFile(theme(), "fonts/new.ttf")
        has(told(), "A style of this theme uses")
        css.removeStyle(id)
        await own.removeThemeFile(theme(), "fonts/new.ttf")
        has(told(), "is in the trash")
        await own.removeThemeFile(theme(), "fonts/gone.ttf")
        has(told(), "doesn't exist anymore")
    })

    test("its styles are added, copied, sorted and removed", async () => {
        const place = "themes/My Panda"
        const names = () => themeIn(place)!.css.filter((f) => f !== "style.css")
        const first = (await own.addStyleTo(place, "One", '.clock { background-image: url("../pictures/leaves-2.png"); }'))!
        const second = (await own.addStyleTo(place, "Two", ".clock { color: blue; }"))!
        equal(names(), ["css/01 One.css", "css/02 Two.css"])
        css.moveStyle(second, -1)
        equal(names(), ["css/01 Two.css", "css/02 One.css"])
        css.moveStyle(`theme/${place}/css/01 Two.css`, -1)
        equal(names(), ["css/01 Two.css", "css/02 One.css"])
        equal([css.styleName(first.replace("01", "02") as never), css.styleName(`theme/${place}/style.css`)], ["One", "My Panda"])
        // To all themes, with its picture
        own.offerCopy(`theme/${place}/css/02 One.css`)
        await choose("All themes")
        await untilTold("is on for all themes now")
        has(css.styleText("own/One.css"), "pictures/leaves-2.png")
        ok(exists(`${css.STYLE_DIR}/pictures/leaves-2.png`))
        // And from there into another theme
        css.setStyleText("own/One.css", `${css.styleText("own/One.css")} .a { background: url("/tmp/gone.png"); }`, false)
        await sleep(200)
        own.offerCopy("own/One.css")
        await choose("My Panda")
        await untilTold("“One” is in “My Panda” now")
        equal(names().length, 3)
        own.offerCopy(`theme/panda`)
        await choose("All themes")
        await untilTold("“Panda” is on for all themes now")
        own.offerExample("Example", ".clock { color: green; }")
        await choose("My Panda")
        await until(() => names().includes("css/04 Example.css"))
        own.offerExample("Example", ".clock { color: green; }")
        await choose("All themes")
        await until(() => settings.css.own.peek().some((s) => s.file === "Example.css"))
        css.moveStyle("own/Example.css", -1)
        css.setStyleOn("own/Example.css", false)
        equal(settings.css.own.peek().map((s) => [s.file, s.on]), [["One.css", true], ["Example.css", false], ["Panda.css", true]])
        for (const s of settings.css.own.peek()) css.removeStyle(`own/${s.file}`)
        for (const name of names().reverse()) css.removeStyle(`theme/${place}/${name}` as never)
        equal([names(), settings.css.own.peek()], [[], []])
        // The main style of a ready-made theme can be replaced.
        await own.changeMainStyle("Forest")
        equal(here(), "theme/theme/changes/forest/style.css")
        equal(css.styleText("theme/changes/forest/style.css").trim(), readText(`${SRC}/assets/themes/forest/style.css`)!.trim())
        await files.deleteTheme(themeChanges.peek()[0])
    })

    test("a style that is still empty doesn't stop anything", async () => {
        const id = (await own.addStyleTo("themes/My Panda", "Nothing"))!
        const copy = await files.copyTheme("themes/My Panda", "Empty copy")
        ok(copy.css.some((f) => f.endsWith("Nothing.css")), copy.css.join())
        await sharing.exportTheme(copy, "/tmp/empty.agstheme", true)
        await files.deleteTheme(copy)
        const added = await sharing.addShared(await sharing.readTheme("/tmp/empty.agstheme"))
        ok(added.css.some((f) => f.endsWith("Nothing.css")), added.css.join())
        await files.deleteTheme(added)
        css.removeStyle(id)
    })

    test("it's shared as one file, for everybody or with everything", async () => {
        const place = "themes/My Panda"
        // The font from the test before
        discardChanges()
        await own.addStyleTo(place, "Paths", `/* file://${HOME}/secret */ .clock { color: red; }`)
        changeTheme(place, (to) => {
            const data = json(`${to}/theme.json`)
            data.commands = { "item:clock:right": `satty ${HOME}/x`, "item:media:middle": "true" }
            data.look.workspaces = { "name:private": { color: "#ff0000" }, "2": { color: "#00ff00" } }
            data.look["lock.picture"] = "pictures/leaves-2.png"
            writeText(`${to}/theme.json`, JSON.stringify(data), false)
        })
        own.shareTheme(themeIn(place)!)
        await choose("With everything")
        await sleep(300)
        await pickFor("/tmp/shared.agstheme")
        if (!exists("/tmp/shared.agstheme")) await sharing.exportTheme(themeIn(place)!, "/tmp/shared.agstheme", true)
        const all = json("/tmp/shared.agstheme")
        equal([all.format, all.name], ["ags-shell-theme", "My Panda"])
        const data = JSON.parse(text(all, "theme.json"))
        equal(data.commands["item:clock:right"], "satty $HOME/x")
        equal(data.look.workspaces, { "2": { color: "#00ff00" } })
        ok(!data.original && data.id)
        has(text(all, "css/01 Paths.css"), "file://~/secret")
        ok(Object.keys(all.files).some((n) => n.startsWith("pictures/")) && !JSON.stringify(all).includes("tester"))

        await sharing.exportTheme(themeIn(place)!, "/tmp/bare.agstheme", false)
        const bare = json("/tmp/bare.agstheme")
        equal(Object.keys(bare.files), ["theme.json"])
        ok(!/pictures\/|commands/.test(text(bare, "theme.json")))
        mayLog("The file can't be saved there")
        own.shareTheme(themeIn(place)!)
        await choose("For everybody")
        await pickFor("/proc/nothing.agstheme")
        await sleep(200)
    })

    test("broken and dangerous files aren't added", async () => {
        const from = "/tmp/shared.agstheme"
        const bad = (edit: Parameters<typeof change>[2]) => change(from, "/tmp/bad.agstheme", edit)
        for (const [edit, why] of [
            [(all: any) => (all.format = "zip"), "isn't a theme"],
            [(all: any) => (all.files["../x.css"] = ""), "can't have this file"],
            [(all: any) => (all.files["pictures/a.svg"] = ""), "can't have this file"],
            [(all: any) => (all.files["pictures/a.png"] = "aGk="), "isn't a picture"],
            [(all: any) => (all.files["fonts/a.ttf"] = "aGk="), "isn't a font"],
            [(all: any) => (all.files["css/a.css"] = 5), "can't have this file"],
            [(all: any) => delete all.files["theme.json"], "damaged"],
            [(all: any) => (all.files = Object.fromEntries(Array.from({ length: 301 }, (_, i) => [`css/${i}.css`, ""]))), "too many files"],
        ] as const) await fails(() => sharing.readTheme(bad(edit as never)), why)
        await fails(() => sharing.readTheme("/tmp/none.agstheme"), "doesn't exist")
        own.addFromCommand("none.agstheme")
        await untilTold("Write the whole path")
        own.addFromCommand("/tmp/none.agstheme")
        await untilTold("This file doesn't exist")
        equal(here(), "theme")
        equal(folderThemes.peek().length, 1)
    })

    test("a theme from somebody else asks first", async () => {
        const other = change("/tmp/shared.agstheme", "/tmp/other.agstheme", (all, file) => {
            const data = JSON.parse(text(all, "theme.json"))
            all.name = "Theirs"
            data.id = "11111111-2222"
            data.look["bar.modules"] = { start: ["clock"], center: [], end: ["power"] }
            data.look["sidebar.side"] = "left"
            data.look["theme.roundness"] = 0.7
            file("theme.json", JSON.stringify(data))
        })
        open()
        own.addFromCommand(other)
        await until(() => textsIn(front()).some((t) => t.includes("Use everything in “Theirs”")), "no question")
        const theme = () => themeIn("themes/Theirs")!
        // Only colors and layout until then
        equal([settings.theme.plain.peek(), settings.theme.roundness.peek(), isAllowed(theme()), canEdit(theme())], [true, 0.7, false, false])
        ok(textsIn(front()).some((t) => t.includes("satty $HOME/x")), "the command isn't shown")
        ok(!css.stylesInUse().length)
        press(front(), "Only colors and layout")
        await choose("Keep my layout")
        equal(settings.sidebar.side.peek(), "right")
        await fails(() => files.copyTheme("themes/Theirs", "x"), "before you copy it")
        await fails(() => files.editableFolder("themes/Theirs"), "before you change it")
        goTo("theme/themes/Theirs")
        await sleep(300)
        press(win(), "Use this theme")
        await until(() => front() !== win())
        press(front(), "Use all but the commands")
        await sleep(200)
        ok(isAllowed(theme()) && !settings.theme.plain.peek() && css.stylesInUse().length > 0)
        equal(savedCommands.peek(), {})
        own.pickTheme("Forest")
        own.pickTheme("themes/Theirs")
        // With the commands
        await sleep(100)
        writeText(`${folder("themes/Theirs")}/css/09 Added.css`, ".clock { color: pink; }")
        refreshThemes()
        ok(!isAllowed(theme()))
        own.pickTheme("themes/Theirs")
        await until(() => front() !== win())
        all(front(), Gtk.Switch)[0].active = true
        await sleep(50)
        press(front(), "Use everything")
        await until(() => savedCommands.peek()["item:media:middle"]?.run === "true")
        ok(allowed.peek().themes!.Theirs.commands)
        // A file that changes while the question is open
        writeText(`${folder("themes/Theirs")}/css/10 More.css`, ".clock { color: pink; }")
        refreshThemes()
        own.pickTheme("themes/Theirs")
        await until(() => front() !== win())
        writeText(`${folder("themes/Theirs")}/css/10 More.css`, ".clock { color: black; }")
        press(front(), "Use all but the commands")
        await untilTold("have just changed")
        ok(!isAllowed(theme()))
        own.refuseTheme()
        allowTheme(theme(), false)
        savedCommands.set({})
    })

    test("a newer version keeps what you changed", async () => {
        const place = "themes/Theirs"
        const newer = change("/tmp/other.agstheme", "/tmp/newer.agstheme", (all, file) => {
            const data = JSON.parse(text(all, "theme.json"))
            data.look["theme.roundness"] = 0.1
            data.look["lock.blur"] = 1
            file("theme.json", JSON.stringify(data))
            file("css/01 Paths.css", ".clock { color: new; }")
            file("css/05 New.css", ".clock { color: red; }")
        })
        own.pickTheme(place)
        settings.lock.blur.set(5)
        settings.theme.roundness.set(1.5)
        await own.saveMine()
        css.removeStyle(`theme/${place}/css/09 Added.css`)
        void own.addTheme(newer)
        await choose("Update this theme")
        await until(() => themeIn(place)!.css.includes("css/05 New.css"), "it wasn't updated")
        const theme = themeIn(place)!
        equal([theme.look["theme.roundness"], theme.look["lock.blur"]], [1.5, 5])
        ok(theme.css.includes("css/10 More.css"), "my style is gone")
        has(readText(`${folder(place)}/css/01 Paths.css`), "color: new")
        await until(() => front() !== win(), "the new files have to be allowed")
        own.refuseTheme()
        void own.addTheme(newer)
        await choose("Keep both")
        await until(() => themeIn("themes/Theirs 2"), "no second one")
        await sleep(200)
        own.refuseTheme()
        await choose("Use its layout")
        equal(settings.sidebar.side.peek(), "left")
        for (const t of ["themes/Theirs", "themes/Theirs 2"]) await own.removeTheme(themeIn(t)!)
        equal(activeTheme.peek().id, FROM_WALLPAPER)
        resetOptions("")
    })

    test("a copy of a ready-made theme gets what is new in that", async () => {
        const place = "themes/My Panda"
        const sum = "0".repeat(64)
        // As if it had been made from an older version: one file was another one, and one is missing now.
        writeText("/tmp/old.css", "old")
        changeTheme(place, (to) => {
            const data = json(`${to}/theme.json`)
            data.original.files["style.css"] = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, "old", -1)
            data.original.look["theme.roundness"] = data.look["theme.roundness"]
            data.original.files["pictures/gone.png"] = sum
            writeText(`${to}/theme.json`, JSON.stringify(data), false)
            writeText(`${to}/style.css`, "old", false)
        })
        ok(sharing.newerReady(themeIn(place)!))
        goTo("theme")
        await sleep(400)
        press(row("“My Panda” can be updated"), "Update")
        await untilTold("is up to date")
        equal(readText(`${folder(place)}/style.css`)!.trim(), readText(`${SRC}/assets/themes/panda/style.css`)!.trim())
        equal(sharing.newerReady(themeIn(place)!), null)
        await own.updateCopy(themeIn(place)!)
        has(told(), "nothing to update")
        ok(themeIn(place)!.css.includes("css/01 Paths.css"))
    })

    test("pictures that are used elsewhere stay when their theme is deleted", async () => {
        const place = "themes/My Panda"
        const picture = `${folder(place)}/${themeIn(place)!.pictures[0]}`
        own.pickTheme("Forest")
        settings.theme.surfaces.set({ bar: { image: picture } } as never)
        await own.removeTheme(themeIn(place)!)
        const now = (settings.theme.surfaces.peek() as any).bar.image
        ok(now !== picture && exists(now), now)
        resetOptions("")
    })

    test("all ready-made themes work, in both modes", async () => {
        mayLog("theme/")
        for (const mode of ["light", "dark"] as const) {
            settings.theme.mode.set(mode)
            for (const theme of READY_THEMES) {
                own.pickTheme(theme.name)
                await sleep(60)
                equal(activeTheme.peek().id, theme.name)
                equal(css.problems.peek(), {}, theme.name)
                ok(settings.wallpaper.current.peek().startsWith("/"), `${theme.name} has no wallpaper`)
            }
        }
        equal(themeWithId("no such theme").id, FROM_WALLPAPER)
        goTo("theme")
        open()
        await sleep(300)
        ok(button(win(), "Undo"))
        resetOptions("")
        closePopup("settings")
    })
})
