// Themes when something goes wrong: a full disk without a trash, links, damaged and huge files. See tests/pc/areas/themes-trouble.sh.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { allowLink } from "../../shared/lib/files/shared-folder"
import { CONFIG_DIR, exists, HOME, readText, sh, writeText } from "../../shared/lib/util"
import * as css from "../../shared/services/look/css/custom-css"
import { activeTheme, themeWithId } from "../../shared/services/look/themes/active-theme"
import * as files from "../../shared/services/look/themes/theme-files"
import { allowTheme, changeTheme, folderThemes, forgetTheme, refreshThemes, themeChanges, themeIn } from "../../shared/services/look/themes/theme-folders"
import { hasChanges, useTheme } from "../../shared/services/look/themes/theme-in-use"
import * as sharing from "../../shared/services/look/themes/theme-sharing"
import { deleteFolder, makeFolder, problemOf } from "../../shared/services/look/themes/theme-storage"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { goTo } from "../../windows/settings/nav"
import * as own from "../../windows/settings/pages/theme/own-themes"
import { choose, front, here, open, pickFor, told, untilTold } from "../customize"
import { all, area, equal, fails, has, makeFont, mayLog, ok, press, sleep, test, textsIn, until, windowOf } from "../lib"

const LEAVES = `${SRC}/assets/themes/panda/pictures/leaves-2.png`
const folder = (place: string) => `${CONFIG_DIR}/${place}`
const json = (path: string) => JSON.parse(readText(path)!)
const list = async (path: string) => (await sh(["ls", "-A", path])).split("\n").filter(Boolean)
const fill = () => sh(["sh", "-c", "head -c 30000000 /dev/zero >/small/fill 2>/dev/null; true"])
const free = () => sh(["rm", "-f", "/small/fill"])
/** Runs something while there is no room on the disk. */
async function full(run: () => Promise<unknown>) {
    await fill()
    try {
        await run()
    } finally {
        await free()
    }
}
/** Changes theme.json of a theme, as its owner */
const edit = (place: string, change: (data: any) => void) =>
    changeTheme(place, (to) => {
        const data = json(`${to}/theme.json`)
        change(data)
        writeText(`${to}/theme.json`, JSON.stringify(data), false)
    })
const text = (all: any, name: string) => new TextDecoder().decode(GLib.base64_decode(all.files[name]))
const coded = (content: string) => GLib.base64_encode(new TextEncoder().encode(content))

area("themes-trouble", () => {
    test("a folder of themes that is a link has to be allowed first", async () => {
        open()
        goTo("theme")
        await own.saveCurrent("First", false, false)
        has(told(), "Your themes folder is a link")
        equal([folderThemes.peek(), await list("/small/themes")], [[], []])
        allowLink("themes")
        allowLink("changes")
        await own.saveCurrent("First", false, false)
        await untilTold("is one of your themes now")
        ok(exists("/small/themes/First/theme.json"))
    })

    test("a full disk changes nothing, and says so", async () => {
        mayLog("writeText(", "No space left", "can't be", "can’t be")
        const before = { first: readText(`${folder("themes/First")}/theme.json`), names: await list("/small/themes") }
        useTheme("themes/First")
        settings.theme.roundness.set(0.25)
        css.addStyle("Mine", ".clock { color: red; }")
        await full(async () => {
            await fails(() => files.saveTheme("Second", false, false), "Your disk may be full")
            await fails(() => files.saveTheme("Second", false, true), "Your disk may be full")
            await own.saveMine()
            has(told(), "Your changes can't be saved")
            // What you changed isn't lost.
            ok(hasChanges.peek() && settings.theme.roundness.peek() === 0.25)
            await fails(() => files.editableFolder("Forest"), "Your disk may be full")
            await fails(() => files.copyTheme("Panda", "Copy"))
            await fails(() => files.copyTheme("themes/First", "Copy"))
            own.offerThemeCopy(themeWithId("Panda"))
            await until(() => textsIn(front()).includes("Copy “Panda”"))
            press(front(), "Save")
            await untilTold("This theme can't be copied")
            equal(await own.addThemePicture("themes/First", LEAVES), null)
            await own.changeMainStyle("Forest")
        })
        refreshThemes()
        equal([readText(`${folder("themes/First")}/theme.json`), await list("/small/themes"), await list("/small/changes")], [before.first, before.names, []])
        equal(folderThemes.peek().map((t) => t.name), ["First"])
        await own.saveMine()
        await untilTold("has your changes now")
        equal(themeIn("themes/First")!.look["theme.roundness"], 0.25)
        css.removeStyle("own/Mine.css")
    })

    test("without a trash, things are deleted", async () => {
        await own.addStyleTo("themes/First", "One", ".clock { color: red; }")
        const name = (await own.addThemePicture("themes/First", LEAVES))!
        await own.removeThemeFile(themeIn("themes/First")!, name)
        has(told(), "is deleted")
        ok(!exists(`/small/themes/First/${name}`))
        const copy = await files.copyTheme("themes/First", "Copy")
        await own.removeTheme(copy)
        has(told(), "“Copy” is deleted")
        equal(await list("/small/themes"), ["First"])
        // It is gone already.
        equal(await files.deleteTheme(copy), false)
        // Only the link, and never what it leads to
        await sh(["sh", "-c", "mkdir -p /small/keep/sub; touch /small/keep/sub/file; ln -s /small/keep /small/link; ln -s /small/keep /small/keep/sub/again"])
        deleteFolder("/small/link")
        ok(!exists("/small/link") && exists("/small/keep/sub/file"))
        deleteFolder("/small/keep")
        deleteFolder("/small/keep")
        ok(!exists("/small/keep"))
    })

    test("a damaged theme never takes the place of one that works", async () => {
        const place = "themes/First"
        const before = readText(`${folder(place)}/theme.json`)
        await fails(() => makeFolder(place, async (to) => void writeText(`${to}/theme.json`, "{")), "is damaged or too big")
        await fails(() => makeFolder(place, async (to) => void (await sh(["sh", "-c", `truncate -s 6M ${to}/theme.json`]))), "is damaged or too big")
        await fails(() => makeFolder(place, async () => {
            throw new Error("stopped")
        }), "stopped")
        // Nothing can be moved in there.
        await fails(() => makeFolder(place, async (to) => {
            writeText(`${to}/theme.json`, '{ "look": {} }')
            await sh(["chmod", "500", "/small/themes"])
        }), "can't replace “First”").finally(() => sh(["chmod", "700", "/small/themes"]))
        equal(readText(`${folder(place)}/theme.json`), before)
        refreshThemes()
        ok(themeIn(place))
        await sh(["rm", "-rf", "/small/themes/.unfinished", "/small/themes/.before"])
    })

    test("somebody else's theme can't be changed or copied before you allow it", async () => {
        const place = "themes/First"
        const theme = themeIn(place)!
        const id = css.addStyle("Yours", ".clock { color: red; }")
        forgetTheme(place)
        await fails(() => files.copyStyle(id, theme), "can't be changed before you allow")
        await fails(() => files.addFile(theme, LEAVES, "pictures"), "can't change “First”")
        await fails(() => files.removeFile(theme, theme.css[0]), "can't change “First”")
        edit(place, (data) => (data.original = { from: "panda", look: {}, files: {} }))
        // Not even this, as nobody allowed it.
        ok(!themeIn(place)!.original)
        allowTheme(theme, false)
        edit(place, (data) => (data.original = { from: "panda", look: {}, files: {} }))
        ok(sharing.newerReady(themeIn(place)!))
        forgetTheme(place)
        await own.updateCopy(themeIn(place)!)
        has(told(), "before you update it")
        allowTheme(themeIn(place)!, false)
        edit(place, (data) => delete data.original)
        css.removeStyle(id)
    })

    test("what can't be in a theme is told, and left out", async () => {
        mayLog("Font.css: A theme can only use")
        const font = await makeFont("/tmp/mine.ttf", "Q")
        const place = "themes/First"
        await files.addFile(themeIn(place)!, "/tmp/mine.ttf", "fonts")
        // A style with a font that only its theme has, for all themes
        const id = (await own.addStyleTo(place, "Font", `.clock { font-family: "${font}"; }`))!
        const copied = await files.copyStyle(id, null)
        has(css.styleText(copied.id), "fonts/mine.ttf")
        // A picture with a name that isn't a picture, a font that isn't one, and one from another place
        writeText("/tmp/not.png", "nothing")
        css.setStyleText(copied.id, '.a { background: url("/tmp/not.png"); } @font-face { font-family: "x"; src: url("/tmp/fake.ttf"); } .b { color: red; }', false)
        writeText("/tmp/fake.ttf", "nothing")
        settings.lock.picture.set("/tmp/not.png")
        settings.wallpaper.current.set("/tmp/gone.png")
        useTheme(place)
        settings.lock.picture.set("/tmp/not.png")
        const { theme, problems } = await files.saveTheme("Problems", false, true)
        has(problems.join("\n"), "can't be copied: /tmp/not.png")
        has(problems.join("\n"), "isn't a font: /tmp/fake.ttf")
        ok(!theme.pictures.some((p) => p.includes("not")) && !theme.fonts.some((f) => f.includes("fake")), [...theme.pictures, ...theme.fonts].join())
        await own.saveCurrent("Problems", false, true)
        has(told(), "There are")
        for (const t of folderThemes.peek().filter((t) => t.name.startsWith("Problems"))) await files.deleteTheme(t)
        css.removeStyle(copied.id)
        css.removeStyle(id)
        // Its font is the one of the theme now.
        useTheme(place)
        settings.theme.font.set(font)
        await own.saveMine()
        equal(themeIn(place)!.look["theme.font"], font)
        equal(themeIn(place)!.fonts, ["fonts/mine.ttf"])
        const copy = await files.saveTheme("With its font", false, false)
        equal(copy.theme.fonts, ["fonts/mine.ttf"])
        await files.deleteTheme(copy.theme)
        resetOptions("")
    })

    test("a theme that is too big, or has too many files, isn't shared", async () => {
        const place = "themes/First"
        await sh(["truncate", "-s", "80M", `${folder(place)}/attribution.txt`])
        await fails(() => sharing.exportTheme(themeIn(place)!, "/tmp/big.agstheme", true), "is too big")
        writeText(`${folder(place)}/attribution.txt`, "By me")
        await sh(["bash", "-c", `mkdir -p ${folder(place)}/css; for i in {1..301}; do : >${folder(place)}/css/$i.css; done`])
        refreshThemes()
        await fails(() => sharing.exportTheme(themeIn(place)!, "/tmp/big.agstheme", true), "has too many files")
        await sh(["sh", "-c", `rm ${folder(place)}/css/*`])
        // A picture that is broken by now
        writeText(`${folder(place)}/pictures/broken.png`, "\x89PNG nothing")
        refreshThemes()
        allowTheme(themeIn(place)!, false)
        edit(place, (data) => (data.look["lock.picture"] = "pictures/broken.png"))
        mayLog("broken.png", "shared-picture")
        await fails(() => sharing.exportTheme(themeIn(place)!, "/tmp/big.agstheme", true), "is damaged. Delete it")
        ok(!exists("/tmp/big.agstheme"))
        await sh(["truncate", "-s", "101M", "/tmp/huge.agstheme"])
        await own.addTheme("/tmp/huge.agstheme")
        has(told(), "bigger than 100 MB")
        equal([problemOf("css/a.css", new Uint8Array(5 * 1024 * 1024 + 1)), problemOf("css/a.css", new Uint8Array(1))], ["is too big", ""])
        await sh(["rm", "/tmp/huge.agstheme", `${folder(place)}/pictures/broken.png`])
        refreshThemes()
        allowTheme(themeIn(place)!, false)
    })

    test("only colors are shared with everybody, and old themes get a name that stays", async () => {
        const place = "themes/First"
        edit(place, (data) => {
            delete data.id
            delete data.versions
            data.look = { "theme.roundness": 0.5, "wallpaper.current": "pictures/a.png", "lock.picture": "wallpaper", "theme.decor": { a: { picture: "pictures/a.png" } }, "no.such": 1, "bar.height": 50 }
        })
        await sharing.exportTheme(themeIn(place)!, "/tmp/bare.agstheme", false)
        const data = JSON.parse(text(json("/tmp/bare.agstheme"), "theme.json"))
        equal(data.look, { "theme.roundness": 0.5, "lock.picture": "wallpaper", "bar.height": 50 })
        ok(data.id && themeIn(place)!.id === data.id, "it gets another id each time")
        // Without files there is nothing to ask when sharing or adding it.
        edit(place, (d) => (d.look = { "theme.roundness": 0.5 }))
        await sh(["sh", "-c", `rm -rf ${folder(place)}/fonts ${folder(place)}/pictures`])
        refreshThemes()
        allowTheme(themeIn(place)!, false)
        own.shareTheme(themeIn(place)!)
        await pickFor(null)
        await sleep(200)
        own.shareTheme(themeIn(place)!)
        await pickFor("/tmp/without ending")
        await untilTold("ready to share")
        // The window of this PC starts in a folder of its own.
        await sh(["sh", "-c", 'mv "$(find /home /tmp -name "without ending.agstheme" | head -1)" /tmp/shared.agstheme'])
        await sh(["mv", "/tmp/shared.agstheme", "/tmp/without ending.agstheme"])
        open()
        await own.addTheme("/tmp/without ending.agstheme")
        await untilTold("“First 2” added to your themes")
        equal([activeTheme.peek().id, settings.theme.roundness.peek(), settings.theme.plain.peek()], ["themes/First 2", 0.5, false])
        // The same one again, in a newer version. Nobody has to allow anything in it.
        const newer = json("/tmp/without ending.agstheme")
        const inside = JSON.parse(text(newer, "theme.json"))
        inside.look["theme.roundness"] = 0.75
        newer.files["theme.json"] = coded(JSON.stringify(inside))
        newer.name = 5
        writeText("/tmp/by file name.agstheme", JSON.stringify(newer))
        equal((await sharing.readTheme("/tmp/by file name.agstheme")).name, "by file name")
        await own.addTheme("/tmp/by file name.agstheme")
        await choose("Update this theme")
        await until(() => settings.theme.roundness.peek() === 0.75, () => `${settings.theme.roundness.peek()} ${told()}`)
        // While another one is in use, it is the one in use then.
        useTheme("Forest")
        await own.addTheme("/tmp/without ending.agstheme")
        await choose("Update this theme")
        await until(() => activeTheme.peek().id === "themes/First 2")
        // And when there is no room for it
        mayLog("No space left", "can't be", "writeText(")
        await own.addTheme("/tmp/by file name.agstheme")
        await full(async () => {
            await choose("Update this theme")
            await untilTold("This theme can't be updated")
        })
        equal(themeIn("themes/First 2")!.look["theme.roundness"], 0.5)
        await own.addTheme("/tmp/by file name.agstheme")
        await full(async () => {
            await choose("Keep both")
            await untilTold("This theme can't be added")
        })
        equal(await list("/small/themes"), ["First", "First 2"])
    })

    test("an update keeps your styles, their pictures, and both names of who made it", async () => {
        const shared = {
            format: "ags-shell-theme",
            version: 1,
            name: "Updated",
            files: {
                "theme.json": coded(JSON.stringify({ id: "12345678-abc", look: {}, versions: { dark: { colors: { primary: "#111111" }, wallpaper: "pictures/a.png" }, light: { colors: {}, wallpaper: "" } } })),
                "css/01 Mine.css": coded('.a { background: url("../pictures/a.png"); }'),
                "css/02 Gone.css": coded(".b { color: red; }"),
                "attribution.txt": coded("Made by Ann"),
                "pictures/a.png": (await sh(["base64", "-w0", LEAVES])).trim(),
            } as Record<string, string>,
        }
        const save = (name: string) => (writeText(name, JSON.stringify(shared)), sharing.readTheme(name))
        const theme = await sharing.addShared(await save("/tmp/one.agstheme"))
        allowTheme(theme, false)
        css.setStyleText(`theme/${theme.place}/css/01 Mine.css`, '.a { background: url("../pictures/a.png"); color: blue; }', false)
        css.removeStyle(`theme/${theme.place}/css/02 Gone.css`)
        changeTheme(theme.place, (to) => void writeText(`${to}/attribution.txt`, "Changed by Bob", false))
        edit(theme.place, (data) => (data.versions.dark.colors.primary = "#222222"))
        // The newer version doesn't have the picture anymore, which your style still shows.
        delete shared.files["pictures/a.png"]
        shared.files["attribution.txt"] = coded("Made by Ann and Eve")
        shared.files["theme.json"] = coded(JSON.stringify({ id: "12345678-abc", look: {}, versions: { dark: { colors: { primary: "#111111", secondary: "#333333" }, wallpaper: "" }, light: { colors: {}, wallpaper: "" } } }))
        const now = await sharing.updateShared(theme, await save("/tmp/two.agstheme"))
        equal([now.css, now.pictures], [["css/01 Mine.css"], ["pictures/a.png"]])
        has(readText(`${folder(now.place)}/css/01 Mine.css`), "blue")
        equal(readText(`${folder(now.place)}/attribution.txt`), "Made by Ann and Eve\n\nChanged by Bob")
        equal(now.versions!.dark.colors, { primary: "#222222", secondary: "#333333" })
        await files.deleteTheme(now)
        await fails(() => sharing.updateShared(now, { name: "", data: { look: {} }, files: new Map() }), "doesn't exist anymore")
    })

    test("a theme that is itself a link stays where it is", async () => {
        await sh(["sh", "-c", `mkdir -p /small/other; cp -r "/small/themes/First 2" /small/other/Linked; ln -s /small/other/Linked /small/themes/Linked`])
        refreshThemes()
        ok(!themeIn("themes/Linked"), "nobody allowed it")
        allowLink("themes/Linked")
        await until(() => themeIn("themes/Linked"))
        allowTheme(themeIn("themes/Linked")!, false)
        useTheme("themes/Linked")
        settings.theme.roundness.set(1.25)
        await own.saveMine()
        equal(json("/small/other/Linked/theme.json").look["theme.roundness"], 1.25)
        await own.removeTheme(themeIn("themes/Linked")!)
        ok(!(await list("/small/themes")).includes("Linked") && exists("/small/other/Linked/theme.json"), told())
    })

    test("questions that come too late do nothing", async () => {
        own.allowAll(true)
        equal(own.refuseTheme(), false)
        own.pickTheme("Forest")
        settings.theme.roundness.set(0.4)
        await own.saveMine()
        equal(themeChanges.peek().map((t) => t.name), ["forest"])
        own.pickTheme("Panda")
        // Reset while another one is in use
        own.offerReset(themeWithId("Forest"))
        await choose("Move everything I saved in it to the trash")
        await untilTold("is like the original again")
        equal([themeChanges.peek(), activeTheme.peek().id], [[], "Panda"])
        own.offerReset(themeWithId("Forest"))
        await choose("Move everything I saved in it to the trash")
        await own.changeMainStyle("themes/First")
        equal(here(), "theme/theme/themes/First/style.css")
        ok(!all(windowOf("settings"), Gtk.Label, (l) => l.label === "undefined").length)
        ok(HOME)
        resetOptions("")
    })
})
