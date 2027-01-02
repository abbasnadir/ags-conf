// Bluetooth: devices, and the questions while pairing.
import { Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { bluetooth, btIcon, btLabel, btPowered } from "../../shared/services/devices/bluetooth"
import { question } from "../../shared/services/devices/bluetooth-pairing"
import { closePopup, openPopup, popupOpen } from "../../shared/services/popups"
import { page, setPage } from "../../sidebar/navigation"
import { all, area, equal, fails, has, ok, press, setDevice, changeDevice, sleep, test, textsIn, until, windowOf } from "../lib"
import { crawl } from "../screens"

const win = () => windowOf("sidebar")
const MOUSE = "/org/bluez/hci0/dev_11_22_33_44_55_77"
const HEADPHONES = "/org/bluez/hci0/dev_11_22_33_44_55_66"

/** Asks the shell the same way as BlueZ does */
const ask = (method: string, kind: string, ...args: unknown[]) =>
    new Promise<unknown[]>((done, failed) =>
        Gio.DBus.system.call(Gio.DBus.system.get_unique_name(), "/ags/bluetooth/agent", "org.bluez.Agent1", method, new GLib.Variant(kind, args as never), null, Gio.DBusCallFlags.NONE, 20000, null, (bus, res) => {
            try {
                done(bus!.call_finish(res).deepUnpack() as unknown[])
            } catch (e) {
                failed(e)
            }
        }),
    )

area("bluetooth", () => {
    test("knows the devices", () => {
        ok(btPowered.peek())
        equal(bluetooth.get_devices().map((d) => d.alias).sort(), ["Headphones", "Mouse"])
        ok(["bluetooth", "bluetooth_connected"].includes(btIcon.peek()))
    })

    test("connects, disconnects and pairs", async () => {
        openPopup("sidebar", "bluetooth")
        await sleep(500)
        const shown = () => textsIn(win()).join("\n")
        has(shown(), "Mouse\nAvailable")
        const headphones = bluetooth.get_devices().find((d) => d.alias === "Headphones")!
        const was = headphones.connected
        press(win(), was ? "Disconnect" : "Connect")
        await until(() => headphones.connected !== was, "nothing changed")
        press(win(), was ? "Connect" : "Disconnect")
        await until(() => headphones.connected === was, "nothing changed back")
        press(win(), "Pair")
        await until(() => bluetooth.get_devices().find((d) => d.alias === "Mouse")!.paired)
        await sleep(300)
        ok(btLabel.peek() !== "Off")
    })

    test("compares a number", async () => {
        closePopup("sidebar")
        await sleep(400)
        const answer = ask("RequestConfirmation", "(ou)", MOUSE, 1234)
        await until(() => question.peek())
        // It comes to the front.
        ok(popupOpen("sidebar").peek() && page.peek() === "bluetooth")
        await sleep(300)
        has(textsIn(win()).join("\n"), "001234")
        press(win(), "Yes, pair")
        await answer
        equal(question.peek(), null)
        const no = ask("RequestConfirmation", "(ou)", MOUSE, 1)
        await until(() => question.peek())
        await sleep(100)
        press(win(), "No")
        await fails(() => no, "Rejected")
    })

    test("types a PIN or a number", async () => {
        const pin = ask("RequestPinCode", "(o)", MOUSE)
        await until(() => question.peek())
        await sleep(100)
        press(win(), "Pair")
        ok(question.peek(), "an empty PIN was sent")
        all(win(), Gtk.Entry, (e) => e.placeholderText === "PIN")[0].text = "0000"
        press(win(), "Pair")
        equal(await pin, ["0000"])
        const number = ask("RequestPasskey", "(o)", MOUSE)
        await until(() => question.peek())
        await sleep(100)
        const entry = all(win(), Gtk.Entry, (e) => e.placeholderText === "Number")[0]
        entry.text = "12a"
        entry.emit("activate")
        ok(question.peek())
        entry.text = "123456"
        entry.emit("activate")
        equal(await number, [123456])
    })

    test("shows a code, and lets a device connect", async () => {
        await ask("DisplayPinCode", "(os)", MOUSE, "99")
        equal([question.peek()!.kind, question.peek()!.code], ["show", "99"])
        question.peek()!.answer(null)
        equal(question.peek(), null)
        await ask("DisplayPasskey", "(ouq)", "/unknown", 7, 0)
        equal([question.peek()!.device, question.peek()!.code], ["A device", "000007"])
        await ask("Cancel", "()")
        equal(question.peek(), null)
        // One that was paired before needs no answer.
        await ask("AuthorizeService", "(os)", HEADPHONES, "x")
        const allowed = ask("AuthorizeService", "(os)", "/unknown", "x")
        await until(() => question.peek())
        question.peek()!.answer("")
        await allowed
        const refused = ask("RequestAuthorization", "(o)", MOUSE)
        await until(() => question.peek())
        // Another question replaces it.
        const next = ask("RequestAuthorization", "(o)", MOUSE)
        await fails(() => refused, "Rejected")
        await sleep(100)
        press(win(), "Don't allow")
        await fails(() => next, "Rejected")
        await ask("Release", "()")
    })

    test("says why a device can't be paired", async () => {
        openPopup("sidebar", "bluetooth")
        await setDevice("org.bluez", MOUSE, "org.bluez.Device1", { Paired: GLib.Variant.new_boolean(false) })
        for (const [error, text] of [["AuthenticationFailed", "The code was wrong"], ["AuthenticationCanceled", "Cancelled"], ["ConnectionAttemptFailed: Page Timeout", "doesn't answer"], ["Failed: no idea", "no idea"]]) {
            await changeDevice("org.bluez", MOUSE, "org.bluez.Device1", "Pair", `raise dbus.exceptions.DBusException('${error}', name='org.bluez.Error.Failed')`)
            await sleep(200)
            press(win(), "Pair")
            await until(() => textsIn(win()).some((t) => t.includes(text)), () => textsIn(win()).join(" | "))
        }
    })

    test("every control of the page", async () => {
        const { used } = await crawl({
            root: () => {
                if (!popupOpen("sidebar").peek()) openPopup("sidebar", "bluetooth")
                if (page.peek() !== "bluetooth") setPage("bluetooth")
                if (!btPowered.peek()) bluetooth.adapter!.powered = true
                return win()
            },
            skip: (name) => /Back$/.test(name),
        })
        ok(used > 4, String(used))
        closePopup("sidebar")
    })
})
