// Wi-Fi, saved networks, VPN and networks with a sign-in page, with the sidebar page that shows them.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { writeText } from "../../shared/lib/util"
import * as saved from "../../shared/services/devices/connections"
import * as net from "../../shared/services/devices/network"
import { openPortal } from "../../shared/services/devices/portal"
import * as wifi from "../../shared/services/devices/wifi"
import { notifications } from "../../shared/services/desktop/notifications"
import { closePopup, openPopup, popupOpen } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { page, setPage } from "../../sidebar/navigation"
import { closeView, openView, view } from "../../sidebar/wifi/view"
import { all, area, called, calls, equal, forgetCalls, has, mayLog, ok, press, setDevice, sleep, test, textsIn, until, windowOf } from "../lib"
import { crawl, pickFile } from "../screens"

const state = () => net.networkState.peek()
const ap = (ssid: string) => state().accessPoints.find((a) => a.ssid === ssid)!
const uuidOf = (name: string) => saved.connections.peek().find((c) => c.name === name)!.uuid
const win = () => windowOf("sidebar")
const NM = ["org.freedesktop.NetworkManager", "/org/freedesktop/NetworkManager", "org.freedesktop.NetworkManager"] as const
const internet = (kind: number) => setDevice(...NM, { Connectivity: GLib.Variant.new_uint32(kind) })
const nmcliFails = (error: string) => writeText("/tmp/nmcli-fails", error)
const field = (placeholder: string) => all(win(), Gtk.Entry, (e) => e.get_mapped() && e.placeholderText?.startsWith(placeholder))[0]
const password = () => all(win(), Gtk.PasswordEntry, (e) => e.get_mapped())[0]
const notices = () => notifications.peek().map((n) => `${n.summary}: ${n.body}`)

area("network", () => {
    test("finds the networks around", () => {
        const { wifi, enabled, connected, active, accessPoints, wired } = state()
        equal([wifi, enabled, connected, active?.ssid, wired], [true, true, true, "Home", false])
        equal(accessPoints.map((a) => a.ssid).sort(), ["Cafe <b>", "Home", "Office", "School", "Weak"])
        equal(net.keyOf(ap("Home")), "secured Home")
        equal(net.keyOf(ap("Cafe <b>")), "open Cafe <b>")
        equal([90, 60, 30, 5].map(net.strengthIcon), ["signal_wifi_4_bar", "network_wifi_3_bar", "network_wifi_2_bar", "network_wifi_1_bar"])
        equal(net.networkLabel.peek(), "Home")
    })

    test("knows what a network needs", () => {
        ok(wifi.needsPassword(ap("Office")) && !wifi.needsPassword(ap("Cafe <b>")))
        ok(wifi.needsUser(ap("School")) && !wifi.needsUser(ap("Office")))
        ok(!wifi.needsPassword({ ...ap("Office"), security: 0x800 }), "Enhanced Open has no password")
        ok(wifi.asksPassword(ap("Office")) && !wifi.asksPassword(ap("Home")))
        ok(wifi.savedNetworks().has("secured Home"))
    })

    test("refuses passwords and servers that can't be right", () => {
        ok(saved.wrongFormat("short", "wpa-psk") && !saved.wrongFormat("long enough", "wpa-psk"))
        ok(saved.wrongFormat("x".repeat(70), "none") && !saved.wrongFormat("12345", "none") && !saved.wrongFormat("x", "sae"))
        for (const server of ["", "radius.school.edu"]) equal(saved.wrongServer(server), "")
        for (const server of ["school", "a b.c", "https://a.b"]) has(saved.wrongServer(server), "looks like")
    })

    test("connects with a password, a user name, hidden and open ones", async () => {
        forgetCalls()
        equal((await wifi.connectTo(ap("Office"), { password: "short" }))!.message, "The password has 8 to 63 characters")
        equal(await wifi.connectTo(ap("Office"), { password: "long enough" }), null)
        await called("connection up uuid")
        ok(!calls().some((c) => c.includes("long enough")), "the password is in the arguments of a command")
        await until(() => saved.connections.peek().some((c) => c.name === "Office"))
        // Again with another one
        equal(await wifi.connectTo(ap("Office"), { password: "another one" }), null)
        equal(saved.connections.peek().filter((c) => c.name === "Office").length, 1)
        equal((await wifi.connectTo(ap("School"), { password: "x" }))!.message, "Enter your user name too")
        has((await wifi.connectTo(ap("School"), { password: "x", user: "ann", server: "no" }))!.message, "A server looks like")
        equal(await wifi.connectTo(ap("School"), { password: "x", user: "ann", method: "ttls", server: "radius.school.edu" }), null)
        await until(() => saved.connections.peek().some((c) => c.name === "School"))
        equal([saved.savedUser(uuidOf("School")), saved.savedServer(uuidOf("School"))], ["ann", "radius.school.edu"])
        forgetCalls()
        equal(await wifi.connectTo(ap("Cafe <b>")), null)
        await called("nmcli --wait 90 device wifi connect Cafe <b>")
        equal(await wifi.connectHidden("Secret", ""), null)
        await called("device wifi connect Secret hidden yes")
        equal(await wifi.connectHidden("Secret 2", "long enough"), null)
        await until(() => saved.connections.peek().some((c) => c.name === "Secret 2"))
        equal(await wifi.connectTo(ap("Home")), null)
    })

    test("says what went wrong", async () => {
        for (const [error, text, login] of [
            ["Error: Connection activation failed: Secrets were required, but not provided.", "Check your password", true],
            ["Error: IP configuration could not be reserved", "gave you no address", false],
            ["Error: Timeout expired (90 seconds)", "didn't answer", false],
            ["Error: No network with SSID could not be found", "out of reach", false],
            ["Error: Something else.", "Something else.", false],
            ["\n", "Could not connect", false],
        ] as const) {
            nmcliFails(error)
            const failed = await saved.nmcli("device")
            has(failed!.message, text)
            equal(failed!.login, login, error)
        }
        // A wrong password isn't kept.
        nmcliFails("Error: Secrets were required")
        ok((await wifi.connectTo(ap("Weak"), { password: "long enough" }))!.login)
        await sleep(300)
        ok(!saved.connections.peek().some((c) => c.name === "Weak"))
        const school = await wifi.connectTo(ap("School"), { password: "x", user: "ann", server: "radius.school.edu" })
        has(school!.message, "Check your login and the server")
        nmcliFails("")
    })

    test("saved connections can be changed", async () => {
        const kinds = Object.fromEntries(saved.connections.peek().map((c) => [c.name, [c.kind, c.login]]))
        equal([kinds.Cable, kinds["Office VPN"], kinds.University, kinds.Home[0]], [["cable", "none"], ["vpn", "user"], ["wifi", "user"], "wifi"])
        equal(saved.savedUser(uuidOf("Office VPN")), "ann")
        equal(saved.savedServer(uuidOf("University")), "radius.uni.edu")
        equal(saved.savedServer(uuidOf("Office VPN")), null)
        equal(await saved.savedPassword(uuidOf("Office")), "secret123")
        equal(await saved.savedPassword(uuidOf("University")), "secret123")
        equal(await saved.savedPassword(uuidOf("Office VPN")), "")
        equal(await saved.setLogin(uuidOf("University"), "bob", "pw", ""), "")
        await sleep(300)
        equal([saved.savedUser(uuidOf("University")), saved.savedServer(uuidOf("University"))], ["bob", ""])
        equal(await saved.setLogin(uuidOf("Office VPN"), "bob", "pw", null), "")
        has(await saved.setLogin(uuidOf("University"), "bob", "pw", "nope"), "looks like")
        has(await saved.setLogin(uuidOf("Office"), "", "short", null), "8 to 63")
        equal(await saved.setLogin(uuidOf("Office"), "", "long enough 2", null), "")
        equal(await saved.setLogin("no such", "", "", null), "This connection is gone")
        forgetCalls()
        equal(await saved.setAuto(uuidOf("Office"), false), null)
        await called("connection.autoconnect no")
        equal(await saved.forget(uuidOf("Office")), null)
        await called("connection delete uuid")
        await saved.disconnectSaved(uuidOf("Office"))
        await called("connection down uuid")
    })

    test("a fixed address and own DNS servers", async () => {
        const id = uuidOf("Cable")
        for (const [address, gateway, dns, text] of [["192.168", "", [], "An address looks like"], ["1.2.3.4/40", "", [], "An address"], ["1.2.3.4", "x", [], "A gateway"], ["", "", ["one"], "“one” isn't"]] as const)
            has(await saved.setAddresses(id, address, gateway, [...dns]), text)
        forgetCalls()
        equal(await saved.setAddresses(id, "192.168.1.20", "192.168.1.1", ["1.1.1.1", "2606:4700::1111"]), "")
        const call = await called("connection modify")
        for (const part of ["ipv4.method manual ipv4.addresses 192.168.1.20/24 ipv4.gateway 192.168.1.1", "ipv4.dns 1.1.1.1 ipv4.ignore-auto-dns yes", "ipv6.dns 2606:4700::1111"]) has(call, part)
        forgetCalls()
        equal(await saved.setAddresses(uuidOf("Home"), "", "", []), "")
        has(await called("connection modify"), "ipv4.method auto")
        // The one in use connects again.
        await called("connection up")
    })

    test("adds a VPN from a file", async () => {
        forgetCalls()
        equal(await saved.importVpn("/tmp/a.conf"), "")
        await called("connection import type wireguard file /tmp/a.conf")
        nmcliFails("Error: failed to find VPN plugin")
        equal(await saved.importVpn("/tmp/a.ovpn"), "Install networkmanager-openvpn first")
        nmcliFails("")
    })

    test("switches off, scans and disconnects", async () => {
        net.setWifiEnabled(false)
        await until(() => !state().enabled)
        equal([net.networkIcon.peek(), net.networkLabel.peek()], ["wifi_off", "Off"])
        net.setWifiEnabled(true)
        await until(() => state().enabled)
        net.scan()
        ok(net.scanning.peek())
        await until(() => !net.scanning.peek(), "it scans forever", 16000)
        net.disconnectWifi()
        await sleep(300)
    })

    test("opens the sign-in page of a hotel once", async () => {
        forgetCalls()
        await internet(2)
        await until(() => state().internet === "portal")
        equal(net.networkLabel.peek(), "Sign in needed")
        await called("xdg-open http://")
        ok(notices().some((n) => n.startsWith("You need to sign in")))
        forgetCalls()
        openPopup("sidebar", "wifi")
        await sleep(500)
        press(win(), "Sign in")
        await called("xdg-open http://")
        ok(!popupOpen("sidebar").peek())
        await internet(3)
        await until(() => net.networkLabel.peek() === "No internet")
        await internet(4)
        await until(() => state().internet === "yes")
        settings.openPortal.set(false)
        forgetCalls()
        await internet(2)
        await until(() => notices().some((n) => n.includes("You can open the sign-in page")))
        equal(calls().filter((c) => c.startsWith("xdg-open")), [])
        openPortal()
        await called("xdg-open")
        await internet(4)
        resetOptions("")
    })

    test("the page asks for passwords and shows what went wrong", async () => {
        openPopup("sidebar", "wifi")
        await sleep(500)
        has(textsIn(win()).join("\n"), "Cafe <b>")
        press(win(), "Weak")
        await sleep(400)
        password().text = "short"
        press(win(), "Connect")
        await sleep(200)
        has(textsIn(win()).join(), "The password has 8 to 63 characters")
        press(win(), "Weak")
        await sleep(400)
        // Hidden ones are found by searching for their name.
        field("Search networks").text = "Invisible"
        await sleep(200)
        has(textsIn(win()).join(), "Hidden network “Invisible”")
        forgetCalls()
        press(win(), "Connect")
        await called("connect Invisible hidden yes")
        await sleep(100)
        has(textsIn(win()).join(), "Connected")
        field("Search networks").text = ""
    })

    test("every control of the pages for networks", async () => {
        mayLog("could not save the network")
        const ids = ["list", "saved", ...["Home", "Cable", "Office VPN", "University"].map(uuidOf)]
        for (const id of ids) {
            const { used } = await crawl({
                root: () => {
                    if (!popupOpen("sidebar").peek()) openPopup("sidebar", "wifi")
                    if (page.peek() !== "wifi") setPage("wifi")
                    if (view.peek() !== id) openView(id)
                    return win()
                },
                skip: (name) => /Back$/.test(name),
                most: 50,
            })
            ok(used > 3, `${id}: ${used}`)
        }
        openPopup("sidebar", "wifi")
        openView("not there")
        await sleep(200)
        has(textsIn(win()).join(), "Not saved any more")
        openView("saved")
        await sleep(300)
        forgetCalls()
        press(win(), "Add a VPN from a file")
        writeText("/tmp/office.conf", "[Interface]")
        await pickFile("/tmp/office.conf")
        await called("file /tmp/office.conf")
        closeView()
        closePopup("sidebar")
    })
})
