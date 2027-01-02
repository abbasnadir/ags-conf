// settings.json is a link to another folder: nothing is read or written there before you allow it, see tests/pc/areas/linked.sh.
import GLib from "gi://GLib"
import { allowed } from "../../shared/lib/files/allowed"
import * as shared from "../../shared/lib/files/shared-folder"
import { CONFIG_DIR, exists, HOME, readText, sh, writeText } from "../../shared/lib/util"
import { notifications } from "../../shared/services/desktop/notifications"
import { settings } from "../../shared/settings/options"
import { waiting } from "../../shared/settings/store"
import { area, equal, has, mayLog, ok, sleep, test, until } from "../lib"

const REAL = `${HOME}/dotfiles/settings.json`
const LINK = `${CONFIG_DIR}/settings.json`
const titles = () => notifications.peek().map((n) => n.summary)

area("linked", () => {
    const start = readText(REAL)

    test("the defaults are used until the link is allowed", async () => {
        equal(settings.bar.height.peek(), 46)
        equal([shared.foundLinks.peek()["settings.json"], waiting.peek()], [REAL, {}])
        settings.bar.spacing.set(9)
        await sleep(500)
        equal(readText(REAL), start, "it was written through the link")
        ok(!exists(`${CONFIG_DIR}/settings.json.bak`))
    })

    test("then its values are used, and those that could do harm ask", async () => {
        shared.allowLink("settings.json")
        equal([settings.bar.height.peek(), settings.bar.spacing.peek(), settings.theme.barOpacity.peek()], [60, 6, 0.4])
        equal(waiting.peek(), { "launcher.searchUrl": "https://other.example/?q=%s" })
        await until(() => titles().includes("There is a mistake in settings.json"), () => titles().join("\n"))
        equal(readText(`${CONFIG_DIR}/settings.json.broken`), start)
        await until(() => !readText(REAL)!.includes("high"), "the wrong value is still there")
        has(readText(REAL), "other.example")
    })

    test("changes go through the link, which stays", async () => {
        settings.bar.height.set(52)
        await until(() => readText(REAL)?.includes("52"), () => readText(REAL)!)
        ok(GLib.file_test(LINK, GLib.FileTest.IS_SYMLINK))
    })

    test("a folder that can't be written is told once", async () => {
        mayLog("writeText(")
        const told = () => titles().filter((t) => t === "Your settings can't be saved").length
        await sh(["chmod", "500", `${HOME}/dotfiles`])
        settings.bar.height.set(53)
        await until(() => told() === 1)
        settings.bar.height.set(54)
        await sleep(600)
        equal([told(), settings.bar.height.peek()], [1, 54])
        await sh(["chmod", "700", `${HOME}/dotfiles`])
        settings.bar.height.set(55)
        await until(() => readText(REAL)?.includes("55"), "it wasn't saved afterwards")
        await sh(["chmod", "500", `${HOME}/dotfiles`])
        settings.bar.height.set(56)
        await until(() => told() === 2, "the next time has to be told again")
        await sh(["chmod", "700", `${HOME}/dotfiles`])
    })

    test("a link that leads somewhere else now asks again", async () => {
        writeText("/tmp/other.json", '{ "bar.height": 99 }')
        await sh(["ln", "-sfn", "/tmp/other.json", LINK])
        equal([shared.readShared("settings.json"), shared.foundLinks.peek()["settings.json"]], [null, "/tmp/other.json"])
        ok(!shared.writeShared("settings.json", "{}"))
        shared.removeLink("settings.json")
        ok(!exists(LINK) && exists("/tmp/other.json") && shared.writeShared("settings.json", "{}"))
    })

    test("links in folders, and around in circles", async () => {
        await sh(["mkdir", "-p", "/tmp/styles", `${CONFIG_DIR}/inside`])
        await sh(["ln", "-s", "/tmp/styles", `${CONFIG_DIR}/styles`])
        await sh(["ln", "-s", "/tmp/other.json", `${CONFIG_DIR}/inside/one`])
        await sh(["ln", "-s", "/tmp/other.json", "/tmp/styles/two"])
        await sh(["ln", "-s", `${CONFIG_DIR}/round`, `${CONFIG_DIR}/round`])
        equal([shared.sharedPath("inside/one"), shared.sharedPath("styles/two"), shared.sharedPath("round"), shared.sharedFiles("styles")], [null, null, null, null])
        equal(shared.foundLinks.peek(), { "inside/one": "/tmp/other.json", styles: "/tmp/styles", round: "" })
        ok(shared.sharedFolders("")!.includes("styles"))
        // Nobody allowed to look into that folder yet.
        shared.removeLink("styles/two")
        ok(exists("/tmp/styles/two"))
        shared.removeLink("inside/one")
        shared.removeLink("round")
        ok(!shared.sharedFiles("")!.includes("round") && !exists(`${CONFIG_DIR}/inside/one`))
        // Only a file can be one.
        ok(!shared.writeShared("inside", "x") && shared.readShared("inside") === null)
        shared.removeLink("inside")
        ok(exists(`${CONFIG_DIR}/inside`), "it isn't a link, so it has to stay")
        shared.allowLink("styles")
        ok(shared.writeShared("styles/new.css", "a") && exists("/tmp/styles/new.css"))
    })

    test("the whole folder is a link", async () => {
        await sh(["mv", CONFIG_DIR, "/tmp/moved"])
        await sh(["ln", "-s", "/tmp/moved", CONFIG_DIR])
        equal([shared.readShared("settings.json"), shared.foundLinks.peek()[""]], [null, "/tmp/moved"])
        shared.allowLink("")
        ok(shared.readShared("settings.json") !== null && shared.writeShared("x.css", "a") && exists("/tmp/moved/x.css"))
        equal(allowed.peek().links?.[""], "/tmp/moved")
        shared.removeLink("")
        ok(!exists(CONFIG_DIR) && exists("/tmp/moved/settings.json"))
        settings.bar.height.set(57)
        await until(() => readText(LINK)?.includes("57"), "a new folder wasn't made")
    })
})
