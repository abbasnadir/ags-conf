// Music: players, the popup with its waves, and what the speakers play as numbers.
import AstalMpris from "gi://AstalMpris"
import { sh } from "../../shared/lib/util"
import { activePlayer, players, setPreferredPlayer } from "../../shared/services/desktop/media"
import * as visualizer from "../../shared/services/desktop/visualizer"
import { closePopup, openPopup } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { resetOptions } from "../../shared/settings/store"
import { all, area, called, equal, forgetCalls, has, ok, sleep, test, textsIn, until, windowOf } from "../lib"
import { crawl, pokeMouse } from "../screens"
import { Gtk } from "ags/gtk4"

const named = (name: string) => players.peek().find((p) => p.identity === name)!
const loudest = () => visualizer.bands.indexOf(Math.max(...visualizer.bands))

area("media", () => {
    test("shows the player that plays, or the one that was picked", async () => {
        equal(players.peek().map((p) => p.identity).sort(), ["Music", "Video"])
        for (const p of players.peek()) p.pause()
        await until(() => players.peek().every((p) => p.playbackStatus === AstalMpris.PlaybackStatus.PAUSED))
        named("Video").play()
        await until(() => activePlayer.peek()?.identity === "Video")
        setPreferredPlayer(named("Music").busName)
        equal(activePlayer.peek()?.identity, "Music")
        setPreferredPlayer("")
        equal(activePlayer.peek()?.identity, "Video")
    })

    test("hears how high a note is", async () => {
        const play = async (hz: number) => {
            const python = `import math,struct,sys\nfor i in range(44100*3): sys.stdout.buffer.write(struct.pack('<hh', *[int(20000*math.sin(i*2*math.pi*${hz}/44100))]*2))`
            void sh(["bash", "-c", `python3 -c "$0" | pacat --rate=44100 --channels=2 --format=s16le`, python])
            await sleep(2000)
            console.log(`    ${hz} Hz: ${[...visualizer.bands].map((b) => b.toFixed(2))}`)
            return loudest()
        }
        let times = 0
        const stop = visualizer.watchMusic(() => times++)
        const low = await play(100)
        await sleep(2000)
        const high = await play(3000)
        ok(times > 20, `only ${times} pictures`)
        ok(high > low + 10, `${low} ${high}`)
        stop()
        stop()
        await sleep(100)
        const before = times
        await sleep(300)
        equal(times, before)
        for (let i = 0; i < 100 && visualizer.settle(); i++);
        ok(!visualizer.settle())
    })

    test("every control of the player", async () => {
        named("Video").play()
        forgetCalls()
        openPopup("media")
        await sleep(800)
        has(textsIn(windowOf("media")).join("\n"), "Song <i>one</i>")
        const { used } = await crawl({ root: () => (openPopup("media"), windowOf("media")) })
        ok(used >= 3, String(used))
        for (const what of ["player next", "player previous", /player (position|seek)/]) await called(what)
        for (const w of all(windowOf("media"), Gtk.Widget)) pokeMouse(w)
    })

    test("waves in every kind", async () => {
        named("Video").play()
        await sleep(800)
        for (const style of ["card", "round"] as const) {
            settings.media.style.set(style)
            openPopup("media")
            for (const waves of ["waves", "bars", "off"] as const) {
                settings.media.waves.set(waves)
                await sleep(400)
            }
        }
        named("Video").pause()
        await sleep(1200)
        resetOptions("media.")
        closePopup("media")
    })

    test("a player that goes away isn't shown anymore", async () => {
        await sh(["/usr/bin/pkill", "-f", "player.py"])
        await until(() => players.peek().length === 0)
        equal(activePlayer.peek(), null)
        openPopup("media")
        await sleep(600)
        ok(textsIn(windowOf("media")).length > 0)
        closePopup("media")
    })
})
