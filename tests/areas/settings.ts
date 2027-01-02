// settings.json: what gets in, what has to ask, and what a theme changes.
import { allow } from "../../shared/lib/files/allowed"
import { CONFIG_DIR, readText, STATE_DIR } from "../../shared/lib/util"
import { animated, lockCurve } from "../../shared/settings/animations"
import { ASKS } from "../../shared/settings/ask"
import * as bar from "../../shared/settings/bar"
import { clock, formatNow, shortTime } from "../../shared/settings/clock"
import { commandOption, savedCommands, setCommand } from "../../shared/settings/commands"
import { settings } from "../../shared/settings/options"
import * as scopes from "../../shared/settings/scopes"
import * as store from "../../shared/settings/store"
import { number, shape } from "../../shared/lib/check"
import { changedKeys, isChanged, resetSurface, SURFACES, surfaceInfo, surfaceOptions } from "../../shared/settings/surfaces"
import { area, equal, has, ok, sleep, test, until } from "../lib"

area("settings", () => {
    test("every option refuses a value of a wrong kind, and keeps its own", () => {
        for (const [key, option] of store.options) {
            const before = JSON.stringify(option.peek())
            for (const wrong of [() => {}, Symbol.iterator, NaN]) {
                equal(store.checkedValue(key, wrong), undefined, key)
            }
            equal(JSON.stringify(option.peek()), before, key)
        }
    })
    test("every default passes its own check", () => {
        for (const [key] of store.options) {
            const value = store.baseValue(key)
            if (value === undefined || value === null) continue
            ok(store.checkedValue(key, value) !== undefined, `${key} doesn't allow its default`)
        }
    })
    test("a change is saved, also as a backup", async () => {
        settings.tasks.remindAt.set("07:30")
        equal(settings.tasks.remindAt.peek(), "07:30")
        await until(() => readText(`${CONFIG_DIR}/settings.json`)?.includes("07:30"), "it isn't in settings.json")
        has(readText(`${CONFIG_DIR}/settings.json.bak`), "07:30")
        store.resetOptions("tasks.")
        ok(settings.tasks.remindAt.peek() !== "07:30")
        settings.tasks.remindAt.set("99:99")
        ok(settings.tasks.remindAt.peek() !== "99:99", "a wrong time isn't taken")
    })
    test("values for all themes can be put back", () => {
        const before = store.baseValues(["bar.height"])
        const height = settings.bar.height.peek()
        store.setBaseValues(["bar.height"], { "bar.height": height + 4 })
        equal(settings.bar.height.peek(), height + 4)
        store.setBaseValues(["bar.height"], before)
        equal(settings.bar.height.peek(), height)
    })
    test("one property of an entry falls back to the usual value", () => {
        const own = store.field<number>(settings.bar.perEdge, "top", "height", settings.bar.height)
        const usual = settings.bar.height.peek()
        equal(own.peek(), usual)
        own.set(usual + 2)
        equal([own.peek(), own(), settings.bar.height.peek()], [usual + 2, usual + 2, usual])
        own.set(undefined as any)
        equal(own.peek(), usual)
    })
    test("a file of its own", () => {
        const own = store.ownFile("own-test.json", { a: 1 }, shape<{ a: number }>({ a: number }, ["a"]))
        equal(own(), { a: 1 })
        own.set({ a: 2 })
        own.set({ b: 3 } as any)
        equal(own.peek(), { a: 2 })
        has(readText(`${STATE_DIR}/own-test.json`), '"a": 2')
    })
    test("what could do harm has to ask", () => {
        for (const key of Object.keys(ASKS)) ok(store.options.has(key), `${key} isn't an option`)
        ok(ASKS["idle.lock"](0, 5) && ASKS["idle.lock"](10, 5) && !ASKS["idle.lock"](3, 5))
        ok(ASKS["idle.enabled"](false, true) && !ASKS["idle.enabled"](true, false))
        ok(ASKS["lock.fingerprint"](true, false) && !ASKS["lock.fingerprint"](false, true))
        ok(ASKS["power.lid"]("off", "lock") && !ASKS["power.lid"]("system", "sleep") && ASKS["launcher.searchUrl"]("a", "b"))
        store.answer("nothing.waits", true)
    })
    test("groups of a theme", () => {
        for (const key of scopes.LOOK_KEYS) ok(store.options.has(key), `${key} isn't an option`)
        equal(scopes.groupOf("bar.height")?.id, "bar")
        equal(scopes.groupOf("power.lid"), undefined)
        equal(scopes.groupCalled("lock").label, "Look of the lock screen")
        const value = { clock: { color: "#fff", time: "%H" }, tray: { size: 3 } }
        ok(scopes.isMixed("bar.items") && !scopes.isMixed("bar.height"))
        const [look, rest] = [scopes.partOf("bar.items", value, "look"), scopes.partOf("bar.items", value, "rest")]
        equal([look, rest], [{ clock: { color: "#fff" }, tray: { size: 3 } }, { clock: { time: "%H" } }])
        equal(scopes.joined(look, rest), value)
    })
    test("bars", () => {
        equal(bar.slotModules({ "top-left": ["clock", "clock", "nonsense" as any] }, "top-left"), ["clock"])
        equal(bar.edgeValues("top").height, settings.bar.height.peek())
        ok(bar.hasBar("top").peek() || bar.hasBar("bottom").peek())
        equal(bar.groupHeight("top").peek(), bar.BARS.top.height.peek() - 2 * bar.BARS.top.padding.peek())
        ok(bar.edgeOptions("bottom").height.peek() > 0)
        const size = bar.itemOption("clock", "timeSize", 15)
        equal(size.peek(), clock.timeSize.peek())
    })
    test("time", () => {
        has(formatNow("%H:%M"), /^\d\d:\d\d$/)
        equal(shortTime(), "%H:%M")
        clock.time.set("%I:%M")
        equal(shortTime(), "%-I:%M %p")
        clock.time.set(undefined as any)
    })
    test("speed of animations", () => {
        equal(animated(100).peek(), 100)
        settings.animations.speed.set("off")
        equal(animated(100).peek(), 0)
        settings.animations.speed.set("normal")
        equal(lockCurve().length, 4)
    })
    test("own commands", () => {
        setCommand("key:test", { run: " echo hi ", keys: "SUPER + F9" })
        equal(savedCommands.peek()["key:test"], { run: "echo hi", keys: "SUPER + F9" })
        const tool = commandOption("tool:links")
        tool.set("my-browser {url}")
        equal(tool.peek(), "my-browser {url}")
        equal(tool(), "my-browser {url}")
        tool.set(" ")
        equal(tool.peek(), "")
        setCommand("no place", { run: "x" })
        equal(savedCommands.peek()["no place"], undefined)
        setCommand("key:test", null)
        equal(savedCommands.get()["key:test"], undefined)
    })
    test("backgrounds of all parts", () => {
        for (const { id } of SURFACES) {
            equal(surfaceInfo(id).id, id)
            const { color, radius } = surfaceOptions(id)
            color.set("#123456")
            equal(color.peek(), "#123456", id)
            ok(isChanged(id), id)
            ok(changedKeys(id).has("color"), id)
            ok(typeof radius() === "number")
            resetSurface(id)
            ok(!isChanged(id), `${id} is still changed`)
        }
        surfaceOptions("media").color.set("#111111")
        surfaceOptions("all").color.set("#222222")
        equal(surfaceOptions("media").color.peek(), "#222222", "all windows")
        resetSurface("all")
    })
    test("nothing waits for an answer at the first start", async () => {
        await sleep(400)
        equal(store.waiting.peek(), {})
        allow({})
    })
})
