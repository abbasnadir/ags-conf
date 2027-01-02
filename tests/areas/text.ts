// Reading and writing text, numbers, colors and keys: everything in shared/lib that has one right answer.
import GLib from "gi://GLib"
import * as check from "../../shared/lib/check"
import * as color from "../../shared/lib/color"
import { lua, luaStr, refOf } from "../../shared/lib/hyprland"
import * as keys from "../../shared/lib/keys"
import { oneLine, simpleMarkup } from "../../shared/lib/outside-text"
import { visible } from "../../shared/lib/questions"
import * as util from "../../shared/lib/util"
import * as palette from "../../shared/services/look/palette"
import { area, calls, equal, fails, forgetCalls, has, mayLog, ok, sleep, test, until } from "../lib"

area("text", () => {
    test("checks let the right values in and no others", () => {
        const cases: [check.Check<any>, unknown, unknown][] = [
            [check.flag, true, true],
            [check.flag, 1, undefined],
            [check.number, 1.5, 1.5],
            [check.number, NaN, undefined],
            [check.number, "1", undefined],
            [check.between(0, 10), 50, 10],
            [check.between(0, 10), -5, 0],
            [check.between(0, 10), "5", undefined],
            [check.minutes, 0, 0],
            [check.minutes, 0.2, 1],
            [check.minutes, 5000, 1440],
            [check.line, "a b", "a b"],
            [check.line, "a\nb", undefined],
            [check.text, "a\nb", "a\nb"],
            [check.text, "a\0b", undefined],
            [check.id, "lock", "lock"],
            [check.id, "constructor", undefined],
            [check.id, "../x", undefined],
            [check.path, "/a b", "/a b"],
            [check.path, "~/a", "~/a"],
            [check.path, "", ""],
            [check.path, "--quit", undefined],
            [check.date, "2028-02-29", "2028-02-29"],
            [check.date, "2027-02-29", undefined],
            [check.date, "1999-01-01", undefined],
            [check.time, "23:59", "23:59"],
            [check.time, "24:00", undefined],
            [check.color, "#abc", "#abc"],
            [check.color, "", ""],
            [check.color, "red", undefined],
            [check.webAddress, "https://a.b/c", "https://a.b/c"],
            [check.webAddress, "file:///etc", undefined],
            [check.keys, "super+s", "SUPER + S"],
            [check.keys, "s", undefined],
            [check.oneOf("a", "b"), "b", "b"],
            [check.oneOf("a", "b"), "c", undefined],
            [check.either(check.flag, check.number), 3, 3],
            [check.either(check.flag, check.number), "3", undefined],
            [check.listOf(check.number), [1, "2", 3], [1, 3]],
            [check.listOf(check.number, 1), [1, 2], [1]],
            [check.listOf(check.number), {}, undefined],
            [check.mapOf(check.id, check.number), { a: 1, b: "x", "a/b": 2 }, { a: 1 }],
            [check.mapOf(check.id, check.number), [], undefined],
            [check.shape<any>({ a: check.number, b: check.flag }, ["a"]), { a: 1, b: 2, c: 3 }, { a: 1 }],
            [check.shape<any>({ a: check.number }, ["a"]), { b: 1 }, undefined],
            [check.like(5), 6, 6],
            [check.like("x"), 6, undefined],
        ]
        cases.forEach(([run, value, expected], i) => equal(run(value), expected, `case ${i + 1}`))
    })
    test("a check for lists can't be guessed from an example", () => fails(() => check.like([]), "only text"))
    test("date formats can't be endless", () => equal(check.dateFormat("%99999d %0005H"), "%d %0H"))
    test("notes have ten lines at most", () => equal(check.note("x\n".repeat(50))!.split("\n").length, 10))

    test("hex colors", () => {
        equal(color.parseHex("#AbC"), "#aabbcc")
        equal(color.parseHex("112233"), "#112233")
        equal(color.parseHex("#12"), null)
    })
    test("colors survive being turned into other kinds and back", () => {
        for (const hex of ["#000000", "#ffffff", "#ff0000", "#12ab34", "#7f7f80", "#fedcba"]) {
            equal(color.hslToHex(color.hexToHsl(hex)), hex, "hsl")
            equal(color.hsvToHex(color.hexToHsv(hex)), hex, "hsv")
        }
        equal(Math.round(color.contrast("#000000", "#ffffff")), 21)
    })
    test("own colors on top of a palette stay readable", () => {
        const names = "primary secondary tertiary surface on_surface on_surface_variant surface_container_low surface_container surface_container_high surface_container_highest on_primary_container".split(" ")
        const palette = Object.fromEntries(names.map((name) => [name, name.startsWith("on_") ? "#eeeeee" : "#202030"]))
        const dark = color.refine({ ...palette, primary: "#aabbff", tertiary: "#ffbbaa" }, true)
        const light = color.refine({ ...palette, surface: "#f4f4f8", on_surface: "#222222" }, false)
        ok(color.contrast(dark.primary, dark.on_primary) > 4.5, "text on the accent")
        ok(light.surface_container_high !== palette.surface_container_high, "light steps are further apart")
        for (const surface of ["#101014", "#fafafa", "#808080"]) {
            const c = color.applyOverrides(dark, { surface, primary: "#3355ff", container: surface, highlight: "#123456" }, true)
            ok(color.contrast(c.on_surface, c.surface) >= 4.5, `text on ${surface}`)
            ok(color.contrast(c.on_primary_container, c.primary_container) >= 4.5, "text on the highlight")
        }
        const c = color.applyOverrides(dark, { on_surface: "#ffeeaa", secondary: "#33aa55" }, true)
        equal(c.on_background, "#ffeeaa")
    })
    test("a dark theme becomes a light one and back", () => {
        const colors = { surface: "#101418", primary: "#88aaff", on_surface: "#eeeeee" }
        const light = color.invertOverrides(colors, false)
        ok(color.hexToHsl(light.surface!).l > 0.9, "light background")
        ok(color.contrast(light.primary!, light.surface!) >= 4.5, "readable accent")
        ok(color.hexToHsl(color.invertOverrides(light, true).surface!).l < 0.2, "dark background again")
    })

    test("shortcuts are written the same way, and harmful ones aren't any", () => {
        equal(keys.parseKeys("win+shift + s"), "SUPER + SHIFT + S")
        equal(keys.parseKeys("shift+SUPER+Tab"), "SUPER + SHIFT + Tab")
        equal(keys.parseKeys("Print"), "Print")
        for (const wrong of ["", "a", "SHIFT + a", "SUPER", "FOO + a", "code:38", "SUPER + a;b"]) equal(keys.parseKeys(wrong), null, wrong)
        equal(keys.parseKeys("code:201"), "code:201")
        equal(keys.canonical("mod4 + S"), "super + s")
    })
    test("keys that programs need", () => {
        ok(keys.isEditing("Delete"))
        ok(!keys.isEditing("SUPER + Delete"))
    })
    test("names of keys", () => {
        equal(keys.hyprlandName(0x61, "a"), "a")
        equal(keys.hyprlandName(0x1008ff11, "AudioLowerVolume"), "XF86AudioLowerVolume")
        equal(keys.hyprlandName(0x1008ff11, "WindowClear"), null)
        equal(keys.hyprlandName(1, null), null)
        equal(keys.keyCaps("SHIFT + SUPER + left"), ["Super", "Shift", "←"])
        equal(keys.prettyKeys("XF86AudioMute"), "Mute")
        equal(keys.prettyKeys("SUPER + SHIFT + code:201"), "Copilot key")
        equal(keys.prettyKeys("code:99"), "Key 99")
        equal(keys.prettyKeys("XF86Launch5"), "Extra key 5")
    })

    test("text from others fits into one line", () => {
        equal(oneLine(" a\n\n b "), "a b")
        equal(oneLine(null), "")
        equal(oneLine("x".repeat(500)).length, 300)
    })
    test("text with tags can always be shown", () => {
        equal(simpleMarkup("<b>a</b> & <i>b"), "<b>a</b> &amp; <i>b</i>")
        equal(simpleMarkup('<a href="x">link</a><br>new'), "link\nnew")
        equal(simpleMarkup('<span size="999999" color="red">x</span>'), '<span color="red">x</span>')
        equal(simpleMarkup('<span color="nocolor">x</span>'), "x")
        equal(simpleMarkup("a &amp; &#65; &#0;"), "a &amp; &#65; ")
        equal(simpleMarkup("</b>x"), "x")
        ok(simpleMarkup("x\n".repeat(5000)).split("\n").length <= 41, "not endless")
        ok(simpleMarkup("<big>".repeat(50) + "x").split("<big>").length <= 7, "not gigantic")
        equal(simpleMarkup(undefined), "")
    })
    test("questions show what is hidden in a text", () => {
        equal(visible("a\nb"), "a ⏎ b")
        has(visible("a\u202eb"), "U+202E")
        has(visible(`a${" ".repeat(20)}b`), "20 spaces")
        equal(visible("👨‍👩‍👧"), "👨‍👩‍👧")
    })

    test("text for Hyprland can't end early", () => {
        equal(luaStr('a"b\\\n'), '"a\\034b\\092\\010"')
        equal(lua(3), "3")
        equal(lua("x"), '"x"')
    })
    test("names of workspaces for Hyprland", () => {
        equal(refOf({ id: 3, name: "3" }), "3")
        equal(refOf({ id: 3, name: "web" }), "3")
        equal(refOf({ id: -1337, name: "mail" }), "name:mail")
        equal(refOf({ id: -98, name: "special:magic" }), "special:magic")
    })

    test("small helpers", () => {
        equal(util.expandHome("~/a"), `${GLib.get_home_dir()}/a`)
        equal(util.expandHome("/a"), "/a")
        equal(util.clamp(5, 0, 3), 3)
        equal(util.ellipsize("abcdef", 4), "abc…")
        equal(util.formatDuration(61), "1:01")
        equal(util.formatDuration(3661), "1:01:01")
        equal(util.formatDuration(-1), "0:00")
        ok(util.isWebLink("HTTPS://a") && util.isWebLink("mailto:a@b") && !util.isWebLink("file:///a"))
        ok(util.which("bash") && !util.which("surely-not-there"))
        ok(util.firstName())
        equal(util.shellQuote("a'b"), `'a'\\''b'`)
    })
    test("how long ago something was", () => {
        const now = Math.floor(Date.now() / 1000)
        equal(util.relativeTime(now), "now")
        equal(util.relativeTime(now - 300), "5m")
        has(util.relativeTime(now - 7200), /^\d\d:\d\d$/)
        has(util.relativeTime(now - 200000), /^\d\d \S+$/)
    })
    test("waiting runs something once, and the last one counts", async () => {
        const seen: number[] = []
        const later = util.debounce(50, (n: number) => seen.push(n))
        later(1), later(2), later(3)
        await sleep(150)
        equal(seen, [3])
        util.timeout(10, () => seen.push(4))
        await until(() => seen.length === 2)
    })
    test("commands", async () => {
        mayLog("sh(false)", "launch(')")
        equal(await util.sh(["echo", "a b"]), "a b")
        equal(await util.sh("false"), "")
        util.launch("touch /tmp/launched")
        await until(() => util.exists("/tmp/launched"))
        util.launch("'")
    })
    test("files", () => {
        mayLog("writeText(/proc", "writeSysfs(/tmp/missing")
        ok(util.writeText("/tmp/a.txt", "hello"))
        equal(util.readText("/tmp/a.txt"), "hello")
        equal(util.readText("/tmp/missing"), null)
        ok(!util.writeText("/proc/nope/x", "a"))
        ok(util.isWritable("/tmp/a.txt") && !util.isWritable("/usr") && !util.isWritable("/missing"))
        util.ensureDir("/tmp/new/folder")
        util.privateDir("/tmp/private")
        ok(util.exists("/tmp/new/folder") && util.exists("/tmp/private"))
        ok(util.writeSysfs("/tmp/a.txt", "HELLO"))
        ok(!util.writeSysfs("/tmp/missing", "a"))
    })

    test("colors that matugen makes, also an old one or a broken one", async () => {
        const names = ["primary", "tertiary", "surface", "on_surface", "surface_container", "surface_container_highest", "outline_variant", "shadow"]
        const colors = (value: (mode: string) => unknown) => Object.fromEntries(names.map((name) => [name, { dark: value("dark"), light: value("light") }]))
        const expected = { dark: { color: "#102030" }, light: { color: "#a0b0c0" }, default: { color: "#102030" } }
        const hex = (mode: string) => (mode === "dark" ? "#102030" : "#a0b0c0")
        equal(palette.parsePalette(JSON.stringify({ colors: colors(hex) }))!.colors.primary, expected)
        equal(palette.parsePalette(JSON.stringify({ colors: colors((m) => ({ color: hex(m) })) }))!.colors.shadow, expected)
        const old = Object.fromEntries(["dark", "light"].map((mode) => [mode, Object.fromEntries([...names, "odd"].map((name) => [name, name === "odd" ? "red?" : hex(mode)]))]))
        const read = palette.parsePalette(JSON.stringify({ colors: old }))!
        equal([read.colors.surface, read.colors.odd], [expected, undefined])
        for (const text of [null, "", "{}", '{"colors":{}}', JSON.stringify({ colors: { ...colors(hex), shadow: undefined } })]) equal(palette.parsePalette(text), null, String(text))
        mayLog("averageColor", "matugen failed")
        equal(palette.averageColor("/no/such.png"), "#8ab4f8")
        ok(/^#[\da-f]{6}$/.test(palette.averageColor(`${SRC}/assets/themes/forest/pictures/forest.jpg`)))
        // The first version that was asked doesn't know an option, so the old way is used from then on.
        const path = GLib.getenv("PATH")!
        await util.sh(["mkdir", "-p", "/tmp/old"])
        util.writeText("/tmp/old/matugen", `#!/bin/sh\necho "matugen $*" >>/tmp/calls.log\ncase "$*" in *--source-color-index*) exit 1;; esac\necho '${JSON.stringify({ colors: old })}'\n`)
        await util.sh(["chmod", "+x", "/tmp/old/matugen"])
        GLib.setenv("PATH", `/tmp/old:${path}`, true)
        for (const count of [2, 1]) {
            forgetCalls()
            equal((await palette.runMatugen(["image", "/a.png"]))?.colors.primary, expected)
            equal(calls().filter((c) => c.startsWith("matugen")).length, count)
        }
        util.writeText("/tmp/old/matugen", "#!/bin/sh\nexit 1\n")
        equal(await palette.runMatugen(["image", "/a.png"]), null)
        GLib.setenv("PATH", path, true)
    })

    test("text with more than fits, and letters that don't exist", () => {
        has(simpleMarkup("x\n".repeat(100)), "…")
        has(simpleMarkup("word <b>x</b> ".repeat(500)), "…")
        equal(simpleMarkup("&#x41;&#65;"), "&#x41;&#65;")
        equal(simpleMarkup("x\n".repeat(39)), "x\n".repeat(39))
        for (const wrong of ["&#x0;", "&#xffffff;", "&#xd800;"]) equal(simpleMarkup(`a${wrong}b`), "ab")
    })
})
