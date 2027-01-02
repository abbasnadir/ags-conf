// The two Lua files that hyprland.lua loads, with a Hyprland that only writes down what it is told. See tests/pc/hypr/test.lua.
import { sh } from "../../shared/lib/util"
import { area, equal, ok, test } from "../lib"

area("hyprland-config", () => {
    test("shortcuts, colors and sounds work with every kind of config", async () => {
        const lines = (await sh(["lua", `${SRC}/tests/pc/hypr/test.lua`, `${SRC}/system/hyprland`])).split("\n")
        ok(lines.filter((l) => l.startsWith("ok ")).length >= 12, lines.join("\n"))
        equal(lines.filter((l) => l.startsWith("FAIL ")), [])
        equal(lines.filter((l) => l.startsWith("never ")), [], "these lines never ran")
    })
})
