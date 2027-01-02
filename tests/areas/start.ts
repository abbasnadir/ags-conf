import app from "ags/gtk4/app"
import { handleCommand } from "../../commands"
import { HELP } from "../../commands/help"
import { registry } from "../../shared/services/popups"
import { area, equal, ok, test } from "../lib"

area("start", () => {
    test("the shell has a bar and all popups", () => {
        ok(app.get_windows().some((w) => w.name?.startsWith("bar") || (w as any).namespace === "ags-bar"), "there is no bar")
        for (const name of ["sidebar", "overview", "media", "session", "wallpaper", "settings", "shortcuts"]) ok(registry.has(name), `${name} is missing`)
    })
    test("unknown commands answer with the help", () => equal(handleCommand(["nothing"]), HELP))
})
