// `ags request`: every command that is in the help.
import AstalMpris from "gi://AstalMpris"
import { handleCommand } from "../../commands"
import { HELP } from "../../commands/help"
import { json } from "../../shared/lib/hyprland"
import { exists, PICTURES } from "../../shared/lib/util"
import { microphone, speaker } from "../../shared/services/devices/audio"
import { brightness } from "../../shared/services/devices/brightness"
import { activePlayer } from "../../shared/services/desktop/media"
import { colorPicker } from "../../shared/services/desktop/screenshot"
import { caffeine } from "../../shared/services/power/caffeine"
import { preset } from "../../shared/services/power/presets"
import { closeAllPopups, popupOpen, registry } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { area, called, equal, forgetCalls, has, ok, sleep, test, until } from "../lib"
import { here } from "../customize"

const ask = (line: string) => handleCommand(line.split(" "))
const fine = (line: string) => equal(ask(line), "ok", line)
const opened = (name: string) => popupOpen(name).peek()

area("commands", () => {
    test("says what it can do", () => {
        equal(ask("help"), HELP)
        equal(ask("nothing like that"), HELP)
        equal(ask("open nothing"), 'unknown popup "nothing"')
        equal(ask("open"), 'unknown popup "undefined"')
        equal(ask("power nothing"), 'unknown action "nothing"')
    })

    test("opens and closes every popup", async () => {
        for (const name of HELP.match(/popups: (.*)/)![1].split(" ")) {
            ok(registry.has(name), name)
            fine(`open ${name}`)
            ok(opened(name), name)
            await sleep(150)
            fine(`toggle ${name}`)
            ok(!opened(name), name)
            fine(`toggle ${name}`)
            fine(`close ${name}`)
            ok(!opened(name), name)
        }
        for (const name of ["overview", "launcher", "sidebar", "media", "session", "settings", "shortcuts", "wallpaper"]) {
            fine(name)
            await sleep(100)
            ok(opened(name === "launcher" ? "overview" : name), name)
            fine("close-all")
        }
        for (const page of HELP.match(/sidebar \[(.*?)\]/)![1].split("|")) {
            fine(`sidebar ${page}`)
            await sleep(200)
            ok(opened("sidebar"), page)
            // Another page doesn't close it.
        }
        fine("close sidebar")
        for (const page of HELP.match(/settings \[(.*?)\]/)![1].split("|")) {
            fine(`settings ${page}`)
            await sleep(100)
            ok(opened("settings") && here() !== "", page)
        }
        fine("settings bar/clock")
        fine("close-all")
        fine("overview 2+3")
        await sleep(300)
        closeAllPopups()
    })

    test("sound, music and brightness", async () => {
        const s = speaker.peek()!
        s.volume = 0.5
        s.mute = false
        await sleep(300)
        fine("volume up")
        await until(() => Math.abs(s.volume - 0.55) < 0.01, `${s.volume}`)
        fine("volume down")
        await until(() => Math.abs(s.volume - 0.5) < 0.01, `${s.volume}`)
        fine("volume mute")
        await until(() => s.mute, "the sound is still on")
        fine("volume up")
        await until(() => !s.mute, "the sound is still off")
        const muted = microphone.peek()!.mute
        fine("mic mute")
        await until(() => microphone.peek()!.mute !== muted, "the microphone is the same")
        fine("mic mute")
        const player = activePlayer.peek()!
        const before = player.playbackStatus
        fine("playback play-pause")
        await until(() => player.playbackStatus !== before, "the player does nothing")
        fine("playback play-pause")
        await until(() => player.playbackStatus === before && player.playbackStatus !== AstalMpris.PlaybackStatus.STOPPED, "the player does not stop")
        forgetCalls()
        fine("playback next")
        await called(/next/i)
        fine("playback previous")
        await called(/previous/i)
        const light = brightness.peek()
        fine("brightness up")
        await called("brightnessctl")
        ok(brightness.peek() > light)
        fine("brightness down")
        ok(Math.abs(brightness.peek() - light) < 0.001)
        has(ask("fan max"), "can't control the fans")
    })

    test("the look", async () => {
        const { mode } = settings.theme
        const { current } = settings.wallpaper
        fine("theme light")
        equal(mode.peek(), "light")
        fine("theme toggle")
        equal(mode.peek(), "dark")
        fine("theme dark")
        equal(ask("theme undo"), "nothing to undo")
        equal(ask("theme add"), "which file?")
        fine("css off")
        equal(settings.css.enabled.peek(), false)
        fine("css on")
        equal(settings.css.enabled.peek(), true)
        fine("wallpaper random")
        await until(() => current.peek())
        const other = `${PICTURES}/Wallpaper/${current.peek().includes("forest") ? "midnight" : "forest"}.jpg`
        fine(`wallpaper ${other}`)
        await until(() => current.peek() === other)
        fine("login-look")
    })

    test("power", async () => {
        fine("caffeine on")
        equal(caffeine.peek(), true)
        fine("caffeine")
        equal(caffeine.peek(), false)
        fine("caffeine off")
        fine("screen off")
        await sleep(200)
        equal((await json<{ dpmsStatus: boolean }[]>("monitors"))![0].dpmsStatus, false)
        fine("screen on")
        for (const name of ["gaming", "saver", "none"]) {
            fine(`preset ${name}`)
            equal(preset.peek(), name)
        }
        fine("power menu")
        ok(opened("session"))
        fine("button power")
        closeAllPopups()
    })

    test("screenshots and the color picker", async () => {
        forgetCalls()
        fine("screenshot")
        await called("slurp")
        await called(/^grim -g/)
        // The editor gets it.
        await called(/^(satty|swappy)/)
        forgetCalls()
        fine("screenshot screen")
        await called(/^grim \//)
        ok(exists(`${PICTURES}/Screenshots`))
        colorPicker()
        await called("hyprpicker")
        await called("wl-copy #12ab34")
    })
})
