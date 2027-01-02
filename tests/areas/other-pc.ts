// A PC that has little of what the other tests have, see tests/pc/areas/other-pc.sh. Everything still works, or says what is missing.
import { Gtk } from "ags/gtk4"
import { hasBacklight } from "../../shared/services/devices/brightness"
import { detectedFanPath, fanMode, hasCoolerControl, hasFanControl, setFan } from "../../shared/services/devices/fans"
import { sensors } from "../../shared/services/devices/sensors"
import * as visualizer from "../../shared/services/desktop/visualizer"
import { applyPreset } from "../../shared/services/power/presets"
import { canLock } from "../../shared/services/power/can-lock"
import { closePopup, openPopup, popupOpen } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { command, installedChoices, openLink, runTool } from "../../shared/lib/tools"
import { hasHistory } from "../../shared/services/desktop/clipboard-history"
import { batteryPresent } from "../../shared/services/devices/battery"
import { bluetooth } from "../../shared/services/devices/bluetooth"
import { notifications } from "../../shared/services/desktop/notifications"
import { lock, locked } from "../../shared/services/windows"
import { readText, writeText } from "../../shared/lib/util"
import { page, setPage } from "../../sidebar/navigation"
import { goTo } from "../../windows/settings/nav"
import { open, row, useScreens } from "../customize"
import { all, area, equal, mayLog, ok, sleep, test, textsIn, until, windowOf } from "../lib"
import { crawl } from "../screens"

const FAN = "/sys/class/hwmon/hwmon1/pwm1_enable"

area("other-pc", () => {
    test("notices what isn't there", () => {
        equal([hasBacklight, batteryPresent.peek(), bluetooth.adapter !== null, canLock.peek(), hasHistory, hasCoolerControl], [false, false, false, false, false, false])
        for (const id of ["terminal", "files", "screenshot", "picker", "wallpaper", "waves"] as const) equal([id, installedChoices(id).length, command(id)], [id, 0, null])
        equal(command("palette"), "builtin")
    })

    test("says so when something can't be done", async () => {
        mayLog("No program", "isn't installed", "hyprlock", "can't", "xdg-open")
        openLink("https://example.com")
        await runTool("terminal", { cmd: "true" }).catch(() => {})
        lock()
        await sleep(1000)
        equal(locked.peek(), false)
        console.log(`    told: ${notifications.peek().map((n) => n.summary).join(" | ")}`)
        ok(notifications.peek().length > 0, "nothing was said")
    })

    test("fans that only know automatic and full speed", async () => {
        equal([detectedFanPath, hasFanControl.peek(), fanMode.peek()], [FAN, true, "auto"])
        settings.presets.maxFans.set(true)
        applyPreset("gaming")
        equal([readText(FAN), fanMode.peek()], ["0", "max"])
        // Some laptops go back by themselves.
        writeText(FAN, "2")
        await until(() => readText(FAN) === "0", "the fans stayed slow", 70000)
        applyPreset("none")
        equal([readText(FAN), fanMode.peek()], ["2", "auto"])
        ok(setFan("max") && setFan("auto"))
        resetOptions("")
    }, 90)

    test("values for the fans are only taken when they are numbers", async () => {
        open()
        goTo("system")
        await sleep(400)
        for (let i = 0; i < 3; i++) {
            for (const b of all(windowOf("settings"), Gtk.Button, (b) => b.get_mapped() && textsIn(b).includes("expand_more"))) b.emit("clicked")
            await sleep(300)
        }
        const field = all(row("Value for full speed"), Gtk.Entry)[0]
        for (const text of ["fast", "200"]) {
            field.text = text
            field.emit("activate")
        }
        equal(settings.hardware.fanMax.peek(), "200")
        closePopup("settings")
        resetOptions("")
    })

    test("temperatures of AMD parts", async () => {
        openPopup("sidebar", "laptop")
        await until(() => sensors.peek().cpu === 47 && sensors.peek().gpu === 39, () => JSON.stringify(sensors.peek()))
        equal(sensors.peek().fans, [1500])
    })

    test("the waves of the music move by themselves", async () => {
        let times = 0
        const stop = visualizer.watchMusic(() => times++)
        await until(() => times > 5 && visualizer.bands.some((b) => b > 0.1), "nothing moves")
        stop()
        const before = times
        await sleep(200)
        equal(times, before)
    })

    test("every control of the sidebar", async () => {
        const { used } = await crawl({
            root: () => {
                if (!popupOpen("sidebar").peek()) openPopup("sidebar", "laptop")
                if (page.peek() !== "main") setPage("main")
                return windowOf("sidebar")
            },
            most: 120,
        })
        ok(used > 10, String(used))
        closePopup("sidebar")
        resetOptions("")
    })

    useScreens((path) => ["home", "lock", "power", "system", "sidebar", "bar", "shortcuts"].includes(path))
})
