// Shortcuts: those of the shell, of workspaces, own commands and the ones in hyprland.lua, as they are in Hyprland afterwards.
import { Gdk, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { allowed } from "../../shared/lib/files/allowed"
import { json } from "../../shared/lib/hyprland"
import { CACHE_DIR, CONFIG_DIR, exists, HOME, readText, writeText } from "../../shared/lib/util"
import * as file from "../../shared/services/desktop/shortcuts/hyprland-file"
import * as hk from "../../shared/services/desktop/shortcuts/hyprland-keys"
import * as shared from "../../shared/services/desktop/shortcuts/shared-shortcuts"
import * as sc from "../../shared/services/desktop/shortcuts/shortcuts"
import { savedCommands } from "../../shared/settings/commands"
import { settings } from "../../shared/settings/options"
import { goTo } from "../../windows/settings/nav"
import { front, open } from "../customize"
import { area, button, equal, has, ok, press, sleep, test, textsIn, until } from "../lib"
import { pressKey } from "../screens"

type HyprBind = { modmask: number; key: string; submap: string; arg: string; dispatcher: string; locked: boolean }
/** How often these keys are bound in Hyprland right now */
const bound = async (mods: number, key: string) => (await json<HyprBind[]>("binds"))!.filter((b) => b.modmask === mods && b.key.toLowerCase() === key.toLowerCase() && !b.submap).length
const find = (id: string) => sc.shortcuts.peek().find((s) => s.id === id)!
const entry = (keys: string) => hk.hyprKeys.peek()!.find((k) => k.keys === keys)!
const settle = () => sleep(600)
const SUPER = 64
const CONFIG = `${HOME}/.config/hypr/hyprland.lua`

area("shortcuts", () => {
    test("knows every shortcut of hyprland.lua, and what it does", () => {
        const say = (keys: string) => hk.describeKey(entry(keys))
        for (const [keys, text, group] of [
            ["SUPER + Q", "Close the window", "Windows"],
            ["SUPER + T", "Run kitty", "Your commands"],
            ["SUPER + B", "Browser", "Your commands"],
            ["SUPER + P", "Take screenshot", "Your commands"],
            ["SUPER + U", "Run foot", "Your commands"],
            ["SUPER + left", "Focus left", "Windows"],
            ["SUPER + SHIFT + left", "Move the window left", "Windows"],
            ["SUPER + mouse_down", "Go to the next workspace", "Workspaces"],
            ["SUPER + S", "Open magic workspace magic", "Workspaces"],
            ["SUPER + M", "Go to workspace mail", "Workspaces"],
            ["SUPER + 1", "Go to workspace 1", "Workspaces"],
            ["SUPER + SHIFT + 2", "Move the window to workspace 2", "Workspaces"],
            ["XF86AudioPlay", "Play or pause music", "Sound and brightness"],
            ["SUPER + D", "Submap moving", "Windows"],
        ]) {
            equal(say(keys), text, keys)
            equal(hk.keyGroup(entry(keys)), group, keys)
        }
        equal(hk.purposeOf(entry("SUPER + T")), "run kitty")
        equal(hk.purposeOf(entry("SUPER + SHIFT + 2")), "move 2")
        equal(hk.codeOf(entry("SUPER + T")), "kitty")
        has(hk.codeOf(entry("SUPER + U")), "exec_cmd")
        has(hk.codeOf(entry("SUPER + left")), 'hl.dsp.focus({ direction = "l" })')
        has(entry("SUPER + Q").file, "hyprland.lua")
        ok(entry("SUPER + Q").line > 5)
        equal(hk.submapKeys.peek().map((k) => [k.submap, k.keys]), [["moving", "Escape"]])
        ok(hk.locks(entry("SUPER + X")) && !hk.locks(entry("SUPER + T")))
    })

    test("describes what other configs can have", () => {
        const say = (name: string, arg: hk.HyprKey["arg"] = "", more = {}) => hk.describeKey({ id: "", keys: "", now: "", taken: false, file: "", line: 1, name, arg, ...more })
        for (const [command, text] of [
            ["playerctl next", "Next song"],
            ["playerctl previous", "Previous song"],
            ["wpctl set-volume @S@ 5%+", "Louder"],
            ["wpctl set-volume @S@ 5%-", "Quieter"],
            ["wpctl set-mute @DEFAULT_AUDIO_SOURCE@ toggle", "Mute the microphone"],
            ["wpctl set-mute @DEFAULT_AUDIO_SINK@ toggle", "Mute"],
            ["ags request brightness up || x", "Brighter"],
            ["ags request brightness down || x", "Darker"],
            ["hyprshutdown", "Leave Hyprland"],
        ])
            equal(say("exec_cmd", command), text)
        equal(say("focus", { workspace: "e-1" }), "Go to the previous workspace")
        equal(say("window.move", { workspace: "special:x" }), "Move the window to magic workspace x")
        equal(say("layout", "togglesplit"), "Layout: togglesplit")
        equal(say("submap", "reset"), "Leave the submap")
        equal(say("window.some_thing"), "window some thing")
        equal(say("function", "", { code: "function M.takeIt() end" }), "Take it")
        equal(say("function"), "Lua function")
        equal(say("function", "", { label: " Mine " }), "Mine")
    })

    test("defaults are in Hyprland, and win over hyprland.lua", async () => {
        equal(sc.keysOf(find("launcher")), "SUPER + R")
        equal(await bound(SUPER, "R"), 1)
        ok(entry("SUPER + R").taken)
        const lost = sc.replaced.peek().find((s) => s.entry === entry("SUPER + R").id)!
        equal(sc.replacedBy(lost), { keys: "SUPER + R", by: "App launcher", chosen: false })
        ok(!sc.works(lost) && sc.works(find("launcher")))
        has(sc.runs(find("launcher")), "ags request launcher")
        has(sc.runs(find("screenshot")), "grim")
        has(sc.runs(find("volume-up")), "wpctl")
        equal(sc.runs(lost), "wofi")
        // The other way around
        await sc.useInstead(lost)
        await settle()
        ok(sc.works(lost) && !sc.works(find("launcher")))
        equal(sc.replacedBy(find("launcher")), { keys: "SUPER + R", by: "Run wofi", chosen: true })
        await sc.useInstead(find("launcher"))
        await settle()
        ok(sc.works(find("launcher")))
    })

    test("what hyprland.lua has for the same is the one that is changed", async () => {
        const two = find("go:2")
        equal(sc.keysOf(two), "SUPER + 2")
        equal(sc.runs(two), "hl.dsp.focus({ workspace = 2 })")
        await sc.setKeys(two, "SUPER + F2")
        await settle()
        equal([await bound(SUPER, "2"), await bound(SUPER, "F2")], [0, 1])
        equal(settings.hyprShortcuts.peek(), { "super + 2": "SUPER + F2" })
        has(readText(`${CACHE_DIR}/hyprland.lua`), '["super + 2"] = "SUPER + F2"')
        await sc.setKeys(two, "SUPER + 2")
        equal(settings.hyprShortcuts.peek(), {})
        await settle()
        equal(await bound(SUPER, "2"), 1)
    })

    test("new keys are taken from what had them", async () => {
        equal(await sc.shortcutUser("SUPER + N"), "“Sidebar”")
        equal(await sc.shortcutUser("SUPER + T"), "“Run kitty”")
        equal(await sc.shortcutUser("SUPER + F9"), null)
        await sc.setKeys(find("ai"), "SUPER + N")
        await settle()
        equal([sc.keysOf(find("ai")), sc.keysOf(find("sidebar"))], ["SUPER + N", ""])
        equal(sc.usersOf("super+n").map((s) => s.id), ["ai"])
        await sc.setKeys(find("ai"), "SUPER + T")
        await settle()
        equal([await bound(SUPER, "N"), await bound(SUPER, "T")], [0, 1])
        sc.resetShortcuts()
        await settle()
        equal([sc.keysOf(find("ai")), sc.keysOf(find("sidebar"))], ["", "SUPER + N"])
        sc.deleted.peek()!.undo()
        await settle()
        equal(sc.keysOf(find("ai")), "SUPER + T")
        sc.resetShortcuts()
        await settle()
    })

    test("two lines with the same keys can be changed apart from each other", async () => {
        const both = hk.hyprKeys.peek()!.filter((k) => k.keys === "SUPER + G")
        equal(both.map((k) => k.arg), ["first", "second"])
        ok(both[0].id !== both[1].id)
        equal(sc.twins(find(`hyprland:${both[0].id}`)), ["second"])
        await hk.changeHyprKey(both[1].id, "SUPER + H")
        await settle()
        equal([await bound(SUPER, "G"), await bound(SUPER, "H")], [1, 1])
        await hk.releaseHyprKey("SUPER + G", "")
        await settle()
        equal(await bound(SUPER, "G"), 0)
        equal(hk.leftovers.peek().map((k) => k.arg), ["first"])
        await hk.bringBack(hk.leftovers.peek()[0])
        await hk.setHyprChanges({})
        await settle()
        equal(await bound(SUPER, "G"), 2)
    })

    test("own commands get keys, a name, and can be deleted", async () => {
        await sc.saveCommand(null, { label: "", run: "env A=1 /usr/bin/systemctl suspend", keys: "SUPER + F5" })
        await settle()
        const mine = sc.usersOf("SUPER + F5")[0]
        equal([mine.label, mine.group, mine.command], ["systemctl suspend", "Your commands", "env A=1 /usr/bin/systemctl suspend"])
        equal(await bound(SUPER, "F5"), 1)
        await sc.saveCommand(mine, { label: "Nap", run: "nap", keys: "SUPER + F6" })
        await settle()
        equal([await bound(SUPER, "F5"), await bound(SUPER, "F6")], [0, 1])
        equal(sc.usersOf("SUPER + F6")[0].label, "Nap")
        sc.deleteShortcut(sc.usersOf("SUPER + F6")[0])
        await settle()
        equal(await bound(SUPER, "F6"), 0)
        equal(Object.keys(savedCommands.peek()), [])
        has(sc.deleted.peek()!.label, "Nap")
        sc.deleted.peek()!.undo()
        await settle()
        equal(await bound(SUPER, "F6"), 1)
        sc.deleteShortcut(sc.usersOf("SUPER + F6")[0])
        // One of hyprland.lua becomes a command of the shell, because the file is never written.
        const kitty = find(`hyprland:${entry("SUPER + T").id}`)
        await sc.saveCommand(kitty, { label: "Terminal", run: "foot", keys: "SUPER + T" })
        await settle()
        equal([await bound(SUPER, "T"), sc.usersOf("SUPER + T")[0].label], [1, "Terminal"])
        equal(entry("SUPER + T").now, "")
        sc.deleteShortcut(sc.usersOf("SUPER + T")[0])
        await hk.setHyprChanges({})
        await settle()
        equal(sc.usersOf("SUPER + T")[0].command, "kitty")
    })

    test("workspaces get keys, also with names and magic ones", async () => {
        settings.bar.specialWorkspaces.set([{ name: "notes", label: "Notes", icon: "star" }])
        for (const [ref, label] of [["5", "Go to workspace 5"], ["name:mail", "Go to mail"], ["special:notes", "Open Notes"]] as const) equal(sc.workspaceShortcut(ref, "go").label, label)
        equal(sc.workspaceShortcut("5", "move").label, "Move the window to workspace 5")
        await sc.setKeys(sc.workspaceShortcut("special:notes", "go"), "SUPER + F7")
        await sc.setKeys(sc.workspaceShortcut("7", "move"), "SUPER + F8")
        await settle()
        equal([await bound(SUPER, "F7"), await bound(SUPER, "F8")], [1, 1])
        for (const ref of ["1", "7", "special:notes", "special:magic", "name:mail"]) ok(sc.workspacesWithKeys.peek().includes(ref), ref)
        settings.workspaceKeys.set({})
        settings.bar.specialWorkspaces.set([])
        await settle()
        equal([await bound(SUPER, "F7"), await bound(SUPER, "F8")], [0, 0])
    })

    test("every group has a list", () => {
        for (const group of sc.GROUPS) ok(sc.listOfGroup(group).length > 0, group)
        ok(!sc.listOfGroup("Your commands").flat().some((s) => s.command === "wofi"))
    })

    test("only safe shortcuts are written for Hyprland", () => {
        const line = (keys: string, kind: file.Does["kind"], arg: string | number) => file.compileBind(keys, { kind, arg })?.line ?? null
        equal(line("super + a", "request", "sidebar laptop"), '{ "SUPER + A", "request", "sidebar laptop" }')
        equal(line("SUPER + A", "run", 'say "hi"\n'), '{ "SUPER + A", "run", "say \\034hi\\034\\010" }')
        equal(line("SUPER + A", "go", 3), '{ "SUPER + A", "go", 3 }')
        for (const [keys, kind, arg] of [["A", "run", "x"], ["SUPER + A", "request", "x; rm"], ["SUPER + A", "go", -1], ["SUPER + A", "go", "special:x y"], ["SUPER + A", "move", 1.5], ["SUPER + A", "level", "up"]] as const) equal(line(keys, kind, arg), null, `${keys} ${kind} ${arg}`)
        has(file.compileBind("XF86AudioRaiseVolume", { kind: "run", arg: "x" })!.code, "locked = true, repeating = true")
        has(file.codeOfDoes({ kind: "magic", arg: "x" }), 'toggle_special("x")')
        file.writeColors({ primary: "#aabbcc", "bad name": "#aabbcc", shadow: "red" })
        has(readText(`${CACHE_DIR}/hyprland.lua`), 'primary = "aabbcc"')
        ok(!/bad name|red/.test(readText(`${CACHE_DIR}/hyprland.lua`)!))
        file.writeColors(null)
        ok(!readText(`${CACHE_DIR}/hyprland.lua`)!.includes("colors"))
        ok(file.loadedBinds().size >= 0)
    })

    test("notices changes in hyprland.lua", async () => {
        const before = readText(CONFIG)!
        await hk.changeHyprKey(entry("SUPER + O").id, "SUPER + F10")
        writeText(CONFIG, before.replace(/hl\.bind\("SUPER \+ O".*\n/, 'hl.bind("SUPER + Y", hl.dsp.exec_cmd("new one"))\nhl.bind("SUPER + W", hl.dsp.exec_cmd("mine"))\n'))
        await until(() => hk.hyprKeys.peek()?.find((k) => k.keys === "SUPER + Y"), "the new line isn't there")
        await settle()
        equal(sc.usersOf("SUPER + Y")[0].command, "new one")
        // What was changed about a line that is gone is forgotten.
        equal(settings.hyprShortcuts.peek(), {})
        // The shell has Super+W already.
        ok(sc.replaced.peek().some((s) => s.command === "mine"))
        equal(await bound(SUPER, "W"), 1)
        writeText(CONFIG, before)
        await until(() => hk.hyprKeys.peek()?.find((k) => k.keys === "SUPER + O"), "the old line isn't there")
        await settle()
    })

    test("keys are recorded with a click", async () => {
        open()
        goTo("shortcuts")
        await settle()
        const win = front().get_root() as Gtk.Window
        const [ok1, found] = Gdk.Display.get_default()!.map_keyval(Gdk.KEY_F11) as unknown as [boolean, Gdk.KeymapKey[]]
        ok(ok1 && found.length, "no F11 on this keyboard")
        const press2 = (keyval: number, code: number, state = 0) => {
            const all = win.observe_controllers()
            for (let i = 0; i < all.get_n_items(); i++) {
                const c = all.get_item(i)
                if (c instanceof Gtk.EventControllerKey && !c.get_name() && c.propagationPhase === Gtk.PropagationPhase.CAPTURE && c.emit("key-pressed", keyval, code, state as Gdk.ModifierType)) return true
            }
            return false
        }
        const recorder = () => button(front(), "Click here, then press your keys. Press Escape to cancel.")
        recorder().emit("clicked")
        await sleep(200)
        has(textsIn(front()).join(), "Press keys…")
        ok(press2(Gdk.KEY_Escape, 9))
        await sleep(100)
        ok(!textsIn(front()).join().includes("Press keys…"))
        recorder().emit("clicked")
        await sleep(100)
        press2(Gdk.KEY_a, 38)
        await sleep(100)
        has(textsIn(front()).join(), "couldn't use “A” in your programs")
        // In use by the sidebar
        recorder().emit("clicked")
        await sleep(100)
        press2(Gdk.KEY_n, 57, Gdk.ModifierType.SUPER_MASK)
        await sleep(300)
        has(textsIn(front()).join(), /already use Super \+ N for “Sidebar”/)
        press(front(), "Use anyway")
        await settle()
        equal(sc.keysOf(find("sidebar")), "")
        sc.resetShortcuts()
        // A free one
        recorder().emit("clicked")
        await sleep(100)
        press2(Gdk.KEY_F11, found[0].keycode, Gdk.ModifierType.SUPER_MASK | Gdk.ModifierType.SHIFT_MASK)
        await settle()
        equal(sc.usersOf("SUPER + SHIFT + F11").length, 1)
        sc.resetShortcuts()
        // Nothing comes
        recorder().emit("clicked")
        await sleep(8300)
        has(textsIn(front()).join(), "didn't receive a key")
        ok(!pressKey(win, Gdk.KEY_F12))
    })

    test("shortcuts can be shared, and those of others have to be accepted", async () => {
        const path = `${CONFIG_DIR}/shortcuts.json`
        ok(shared.setSharing(true))
        ok(shared.sharing.peek())
        equal(JSON.parse(readText(path)!).shortcuts.launcher, "SUPER + R")
        // Stays up to date
        await sc.setKeys(find("ai"), "SUPER + F3")
        await until(() => JSON.parse(readText(path)!).shortcuts.ai === "SUPER + F3")
        // Somebody else's copy
        await sleep(600)
        writeText(path, JSON.stringify({ shortcuts: { ai: "SUPER + F4", sidebar: "SUPER + T", launcher: "A", nothing: "SUPER + Z", media: "SUPER + F4" } }))
        const other = await until(() => shared.newShortcuts.peek(), "nothing new was found")
        ok(!shared.sharing.peek())
        equal(other, { ai: "SUPER + F4", sidebar: "SUPER + T" })
        equal(shared.describeShortcuts(other), ["Sidebar: Super + T (replaces “kitty”)", "AI chat: Super + F4"])
        equal(sc.keysOf(find("ai")), "SUPER + F3")
        shared.answerShortcuts()
        equal(shared.newShortcuts.peek(), null)
        ok(shared.otherShortcuts.peek())
        shared.askAgain()
        ok(shared.newShortcuts.peek())
        await shared.takeShortcuts(other)
        await settle()
        equal([sc.keysOf(find("ai")), sc.keysOf(find("sidebar"))], ["SUPER + F4", "SUPER + T"])
        equal(shared.otherShortcuts.peek(), null)
        ok(shared.setSharing(true) && shared.setSharing(false))
        ok(!exists(path) && !allowed.peek().shortcuts?.on)
        sc.resetShortcuts()
        GLib.unlink(path)
        await settle()
    })
})
