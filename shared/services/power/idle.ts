// Locks, turns the screen off and sleeps when nobody uses the PC. The waiting is done by hypridle or
// swayidle, which run while this is switched on and something is allowed to happen.
import { Process, subprocess } from "ags/process"
import AstalBattery from "gi://AstalBattery"
import AstalMpris from "gi://AstalMpris"
import { createComputed, createBinding, createState } from "gnim"
import { currentTool } from "../../lib/tools"
import { CACHE_DIR, debounce, ensureDir, sh, which, writeText } from "../../lib/util"
import { settings } from "../../settings/options"
import { players } from "../desktop/media"
import { battery, batteryPresent } from "../devices/battery"
import { caffeine } from "./caffeine"
import { canLock } from "./can-lock"

const CONFIG = `${CACHE_DIR}/hypridle.conf`

type Step = { minutes: number; run: string; resume?: string }

const onBattery = createComputed(() => batteryPresent() && createBinding(battery, "state")() === AstalBattery.State.DISCHARGING)
const playing = createComputed(() =>
    players().some((p) => createBinding(p, "playbackStatus")() === AstalMpris.PlaybackStatus.PLAYING),
)

const steps = createComputed<Step[]>(() => {
    const { enabled, lock, screenOff, sleep, sleepOnBattery, whilePlaying } = settings.idle
    if (!enabled() || caffeine() || (!whilePlaying() && playing())) return []
    return [
        { minutes: canLock() ? lock() : 0, run: "ags request lock" },
        { minutes: screenOff(), run: "ags request screen off", resume: "ags request screen on" },
        { minutes: onBattery() ? sleepOnBattery() : sleep(), run: "ags request power sleep" },
    ].filter((s) => s.minutes > 0)
})

/** The user already runs one with a config of their own. */
const [otherRunning, setOtherRunning] = createState(false)
export { otherRunning }

let daemon: Process | null = null
/** What it was started for, "" when it isn't running */
let current = ""

function commandFor(program: string, list: Step[]) {
    if (program === "swayidle") {
        return ["swayidle", ...list.flatMap((s) => ["timeout", String(s.minutes * 60), s.run, ...(s.resume ? ["resume", s.resume] : [])])]
    }
    ensureDir(CACHE_DIR)
    writeText(
        CONFIG,
        list
            .map((s) => `listener {\n  timeout = ${s.minutes * 60}\n  on-timeout = ${s.run}\n${s.resume ? `  on-resume = ${s.resume}\n` : ""}}\n`)
            .join("\n"),
    )
    return ["hypridle", "-q", "-c", CONFIG]
}

const sync = debounce(300, async () => {
    const list = steps.peek()
    const program = currentTool("idle")?.id
    const wanted = list.length && program ? `${program} ${JSON.stringify(list)}` : ""
    if (wanted === current) return
    current = wanted
    daemon?.kill()
    daemon = null
    if (!program || !wanted) return

    // The old one needs a moment to be gone.
    const others = await sh(["bash", "-c", "sleep 0.3; pgrep -u $UID -x 'hypridle|swayidle' || true"])
    if (current !== wanted) return
    setOtherRunning(others.trim() !== "")
    if (others.trim()) {
        current = ""
        return
    }
    // Ends together with the shell, also when that crashes.
    const wrapper = which("setpriv") ? ["setpriv", "--pdeathsig", "TERM"] : []
    const started = subprocess([...wrapper, ...commandFor(program, list)], () => {}, () => {})
    daemon = started
    started.connect("exit", () => {
        if (daemon !== started) return
        console.error(`${program} stopped`)
        daemon = null
        current = ""
    })
})

export function initIdle() {
    steps.subscribe(sync)
    settings.tools.selected.get.subscribe(sync)
    sync()
}
