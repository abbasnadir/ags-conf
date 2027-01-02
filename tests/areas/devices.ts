// Devices that few PCs have: unusual screens, every kind of Bluetooth device, a lid, and a network that fails. See also tests/pc/areas/devices.sh.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { hstate, setRefresh } from "../../shared/lib/hyprland"
import { backlights, brightness, setBrightness } from "../../shared/services/devices/brightness"
import * as saved from "../../shared/services/devices/connections"
import { hasFanControl, setFan } from "../../shared/services/devices/fans"
import * as net from "../../shared/services/devices/network"
import { cpuTemperature } from "../../shared/services/devices/sensors"
import * as wifi from "../../shared/services/devices/wifi"
import { initPower, lidSwitch, pressed } from "../../shared/services/power/buttons"
import { closePopup, openPopup } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { goTo } from "../../windows/settings/nav"
import { open } from "../customize"
import { all, area, called, changeDevice, equal, forgetCalls, has, mayLog, ok, press, setDevice, signal, sleep, test, textsIn, until, windowOf, withHyprland } from "../lib"

const NM = "org.freedesktop.NetworkManager"
const WIFI = "/org/freedesktop/NetworkManager/Devices/wifi0"
const text = (value: string) => GLib.Variant.new_string(value)
const fails = (name: string) => `raise dbus.exceptions.DBusException('no', name='${name}')`

area("devices", () => {
    test("a screen keeps its colors and its changing refresh rate", async () => {
        const screen = { name: "DP-1", width: 1920, height: 1080, x: 0, y: -20, scale: 1.25, transform: 1, refreshRate: 60, availableModes: ["1920x1080@60.00Hz", "1920x1080@144.00Hz", "1280x720@240.00Hz"], vrr: false, currentFormat: "XRGB8888", mirrorOf: "none", colorManagementPreset: "srgb", sdrBrightness: 1, sdrSaturation: 1 }
        const after = async (change: object, ...speed: [output: string, speed: "high" | "low", mode: string]) => {
            let line = ""
            await withHyprland({ "j/monitors": [{ ...screen, ...change }] }, async (told) => {
                await setRefresh(...speed)
                line = told.find((t) => t.startsWith("eval")) ?? ""
            })
            return line
        }
        const plain = await after({}, "", "high", "")
        equal(plain, 'eval hl.monitor({ output = "DP-1", mode = "1920x1080@144.00", position = "0x-20", scale = 1.25, transform = 1 })')
        has(await after({ vrr: true }, "DP-1", "high", ""), ", vrr = 1 })")
        for (const currentFormat of ["XRGB2101010", "XBGR16161616F"]) has(await after({ currentFormat }, "DP-1", "high", ""), ", bitdepth = 10 })")
        has(await after({ colorManagementPreset: "hdr", sdrBrightness: 1.2 }, "DP-1", "high", ""), 'cm = "hdr", sdrbrightness = 1.2, sdrsaturation = 1')
        has(await after({ vrr: undefined, currentFormat: undefined, colorManagementPreset: undefined }, "DP-1", "high", "1280x720@240.00"), 'mode = "1280x720@240.00"')
        // Nothing to change, no mode that fits, or a copy of another screen
        equal(await after({}, "DP-1", "low", ""), "")
        equal(await after({ availableModes: [] }, "DP-1", "low", ""), "")
        equal(await after({ mirrorOf: "1" }, "DP-1", "high", ""), "")
        await withHyprland({ "j/monitors": "not JSON" }, () => setRefresh("", "low", ""))
    })

    test("the lid only does something without another screen", async () => {
        await withHyprland({ "j/devices": { switches: [{ name: "Tablet Mode" }, { name: "Lid Switch" }] } }, async (told) => {
            await initPower()
            equal(lidSwitch.peek(), "Lid Switch")
            settings.power.lid.set("lock")
            await until(() => told.some((t) => t.includes("switch:on:Lid Switch") && t.includes("switch:off:Lid Switch")), () => told.join("\n"))
            // Without the permission it stays with the system, and doesn't happen twice.
            await changeDevice("org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager", "Inhibit", fails("org.freedesktop.DBus.Error.AccessDenied"))
            mayLog("inhibit", "AccessDenied", "logind")
            told.length = 0
            settings.power.powerButton.set("lock")
            await until(() => told.some((t) => t.includes("ags_power_binds = {  }")), () => told.join("\n"))
            settings.power.lid.set("system")
        })
        settings.power.lid.set("sleep")
        const monitors = hstate.peek().monitors
        ok(monitors.length === 1)
        forgetCalls()
        hstate.peek().monitors = [...monitors, ...monitors]
        pressed("lid")
        await sleep(300)
        hstate.peek().monitors = monitors
        resetOptions("")
    })

    test("the brightness of the screen that is on", () => {
        equal([...backlights].sort(), ["asus_screenpad", "card0", "card1"])
        equal(brightness.peek(), 0.5)
        forgetCalls()
        setBrightness(0)
        return called("card1")
    })

    test("fans that can only be read, or not at all", async () => {
        equal([hasFanControl.peek(), setFan("max"), cpuTemperature()], [false, false, 41])
        open()
        goTo("system")
        await sleep(400)
        for (let i = 0; i < 3; i++) {
            for (const b of all(windowOf("settings"), Gtk.Button, (b) => b.get_mapped() && textsIn(b).includes("expand_more"))) b.emit("clicked")
            await sleep(300)
        }
        const shown = () => textsIn(windowOf("settings")).join("\n")
        has(shown(), "Fans\nNone found\nCustom fan speeds\nNot supported by this PC")
        settings.hardware.fanPath.set("board/pwm1_enable")
        await until(() => shown().includes("1, you can control them after adding the udev rule"), shown)
        ok(!hasFanControl.peek())
        closePopup("settings")
        resetOptions("")
    })

    test("every kind of Bluetooth device has its picture", async () => {
        const path = "/org/bluez/hci0/dev_11_22_33_44_55_77"
        const kinds = { "audio-headset": "headphones", "audio-headphones": "headphones", "audio-card": "speaker", "phone": "smartphone", "input-mouse": "mouse", "input-keyboard": "keyboard", "input-gaming": "stadia_controller", "computer": "computer", "printer": "bluetooth" }
        openPopup("sidebar", "bluetooth")
        await sleep(500)
        for (const [kind, icon] of Object.entries(kinds)) {
            await setDevice("org.bluez", path, "org.bluez.Device1", { Icon: text(kind) })
            await until(() => textsIn(windowOf("sidebar")).join("\n").includes(`${icon}\nMouse`), () => `${kind}: ${textsIn(windowOf("sidebar")).join(" ")}`)
        }
        // One that doesn't answer
        await changeDevice("org.bluez", "/org/bluez/hci0/dev_11_22_33_44_55_66", "org.bluez.Device1", "Connect", fails("org.bluez.Error.Failed").replace("'no'", "'br-connection-page-timeout'"))
        if (textsIn(windowOf("sidebar")).includes("Disconnect")) press(windowOf("sidebar"), "Disconnect")
        await until(() => textsIn(windowOf("sidebar")).includes("Connect"))
        press(windowOf("sidebar"), "Connect")
        await until(() => textsIn(windowOf("sidebar")).includes("This device doesn't answer. Turn it on and move it closer."))
        await setDevice("org.bluez", path, "org.bluez.Device1", { Connected: GLib.Variant.new_boolean(true) })
        await setDevice("org.bluez", path, "org.bluez.Battery1", { Percentage: GLib.Variant.new_byte(80) }).catch(() => {})
        await until(() => textsIn(windowOf("sidebar")).join("\n").includes("Mouse\nConnected"))
        closePopup("sidebar")
    })

    test("swayidle does the same as hypridle", async () => {
        forgetCalls()
        const { enabled, lock, screenOff, sleep: whenSleep } = settings.idle
        settings.tools.selected.set({ idle: "swayidle" })
        enabled.set(true)
        lock.set(5)
        screenOff.set(10)
        whenSleep.set(0)
        settings.idle.sleepOnBattery.set(0)
        await called("swayidle timeout 300 ags request lock timeout 600 ags request screen off resume ags request screen on", 8000)
        forgetCalls()
        lock.set(0)
        await called(/^swayidle timeout 600 ags/, 8000)
        enabled.set(false)
        resetOptions("")
        await sleep(600)
    })

    test("the icon says how the network is", async () => {
        const isNow = (icon: string, label: string) => until(() => net.networkIcon.peek() === icon && net.networkLabel.peek() === label, () => `${net.networkIcon.peek()} ${net.networkLabel.peek()} instead of ${icon} ${label}: ${JSON.stringify(net.networkState.peek())}`)
        const wifiIs = async (state: number, old: number) => {
            await setDevice(NM, WIFI, `${NM}.Device`, { State: GLib.Variant.new_uint32(state), StateReason: new GLib.Variant("(uu)", [state, 0]) })
            await signal(NM, WIFI, `${NM}.Device`, "StateChanged", "uuu", [state, old, 0].map((n) => GLib.Variant.new_uint32(n)))
        }
        await isNow("signal_wifi_4_bar", "Home")
        await wifiIs(50, 100)
        await isNow("wifi_find", "Not connected")
        await wifiIs(30, 50)
        await isNow("signal_wifi_statusbar_not_connected", "Not connected")
        await wifiIs(100, 30)
        await isNow("signal_wifi_4_bar", "Home")
    })

    test("NetworkManager refuses what you want", async () => {
        mayLog("could not", "no")
        const SETTINGS = ["/org/freedesktop/NetworkManager/Settings", `${NM}.Settings`] as const
        const ap = (ssid: string) => net.networkState.peek().accessPoints.find((a) => a.ssid === ssid)!
        await changeDevice(NM, WIFI, `${NM}.Device.Wireless`, "RequestScan", fails(`${NM}.Device.NotAllowed`))
        net.scan()
        await until(() => !net.scanning.peek(), "it scans forever", 3000)
        await changeDevice(NM, WIFI, `${NM}.Device`, "Disconnect", fails(`${NM}.Device.NotActive`))
        net.disconnectWifi()
        await changeDevice(NM, SETTINGS[0], SETTINGS[1], "AddConnection2", fails(`${NM}.Settings.PermissionDenied`))
        await changeDevice(NM, SETTINGS[0], SETTINGS[1], "AddConnection", fails(`${NM}.Settings.PermissionDenied`))
        equal((await wifi.connectTo(ap("Office"), { password: "long enough" }))?.message, "NetworkManager didn't accept this network")
        const vpn = saved.connections.peek().find((c) => c.name === "Office VPN")!
        await saved.setLogin(vpn.uuid, "a", "b", null)
        // WPA3, and the very old kind
        for (const security of [0x400, 0]) equal((await wifi.connectTo({ ...ap("Office"), security }, { password: security ? "long enough" : "12345" }))?.message, "NetworkManager didn't accept this network")
        await sleep(300)
    })
})
