// Runs hyprlock and looks after it. Hyprland knows best whether the screen is locked, so it is asked instead of guessing.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { hstate, json } from "../../shared/lib/hyprland"
import { CACHE_DIR, debounce, ensureDir, exists, sh, wait } from "../../shared/lib/util"
import { fontVariables } from "../../shared/services/look/themes/theme-fonts"
import { settings } from "../../shared/settings/options"
import { CONFIG, isOutdated, writeConfig, writePlainConfig } from "./config"

const OWN_CONFIG = `${GLib.get_user_config_dir()}/hypr/hyprlock.conf`
export const LOG = `${CACHE_DIR}/hyprlock.log`
/** After this many crashes it gets a config that is as simple as possible, and more time in between. */
const PLAIN_AFTER = 2

export type Options = {
    /** Before sleep, when there's no time for loading pictures and fading in */
    fast?: boolean
    /** Any key or moving the mouse unlocks it for a while */
    preview?: boolean
    covered(): void
    gone(): void
    /** hyprlock doesn't work, and the screen isn't locked */
    failed(): void
}

/** The user's own hyprlock.conf is shown, which has buttons of its own or wants none. */
const [ownLook, setOwnLook] = createState(false)
export { ownLook }

let active = false
export const hyprlockActive = () => active

let previewing = false
/** A preview doesn't ask for the password, so it doesn't count as locked. */
export const previewActive = () => previewing
/** It was ended to start again. */
let replacing = false

const askLocked = async () => (await json<{ locked?: boolean }>("locked"))?.locked
const isLocked = async () => (await askLocked()) === true
/** Not the opposite: Hyprland may also not answer. */
const isUnlocked = async () => (await askLocked()) === false

const user = GLib.get_user_name()
/** Only those of this session. You can be logged in twice, and locking the other one is no business of this shell. */
const FIND = `for p in $(pgrep -x -u "$0" hyprlock); do
    tr '\\0' '\\n' 2>/dev/null </proc/$p/environ | grep -qxF "HYPRLAND_INSTANCE_SIGNATURE=$HYPRLAND_INSTANCE_SIGNATURE" && echo $p
done
true`
const findRunning = async () => (await sh(["bash", "-c", FIND, user])).split(/\s+/).filter(Boolean)
const isRunning = async () => (await findRunning()).length > 0

async function signal(name: "TERM" | "KILL") {
    const found = await findRunning()
    if (found.length) await sh(["kill", `-${name}`, ...found])
}

/** hyprlock ignores this until it is on every screen, so one time may not be enough. One that comes later isn't meant. */
export async function unlockHyprlock() {
    const first = await findRunning()
    for (let i = 0; i < 10; i++) {
        const left = (await findRunning()).filter((pid) => first.includes(pid))
        if (!left.length) return
        await sh(["kill", "-USR1", ...left])
        await wait(300)
    }
}

/** Whether one is there that this shell didn't start, or not since it was restarted. */
export const hyprlockLocks = async () => (await isLocked()) && (await isRunning())

const wantsOwnConfig = () => settings.lock.ownConfig.peek() && exists(OWN_CONFIG)

/** Whether Hyprland lets a new lock screen take over from one that is gone. system/hyprland/shell.lua allows it. */
const canReplace = async () => {
    const option = await json<{ bool?: boolean; int?: number }>("getoption misc:allow_session_lock_restore")
    return option?.bool === true || option?.int === 1
}

/** Picks something simpler after each crash. Returns the config to use, or null for that of the user. */
function prepareConfig(crashes: number) {
    if (!crashes && wantsOwnConfig()) return null
    try {
        if (crashes < PLAIN_AFTER) {
            writeConfig()
            return CONFIG
        }
    } catch (e) {
        console.error("hyprlock config:", e)
    }
    try {
        writePlainConfig()
    } catch (e) {
        console.error("hyprlock config:", e)
    }
    return CONFIG
}

/** Resolves to whether it ended the normal way. In a session of its own, so it stays when the shell ends. */
function run(config: string | null, { fast, preview }: Pick<Options, "fast" | "preview">, variables: Record<string, string>): Promise<boolean> {
    const command = [
        "setsid",
        "hyprlock",
        ...(config ? ["-c", config] : []),
        ...(fast ? ["--immediate-render", "--no-fade-in"] : []),
        ...(preview ? ["--grace", "60"] : []),
    ]
    ensureDir(CACHE_DIR)
    const launcher = new Gio.SubprocessLauncher({ flags: Gio.SubprocessFlags.STDERR_MERGE })
    launcher.set_stdout_file_path(LOG)
    for (const [name, value] of Object.entries(variables)) launcher.setenv(name, value, true)
    const child = launcher.spawnv(command)
    return new Promise((resolve) =>
        child.wait_async(null, (_, res) => {
            try {
                child.wait_finish(res)
            } catch (e) {
                console.error("hyprlock:", e)
            }
            resolve(child.get_successful())
        }),
    )
}

/** Runs it until the screen is unlocked. `running` is for one that was started by somebody else. */
async function lookAfter({ covered, gone, failed, ...options }: Options, running: boolean) {
    let wasLocked = false
    let over = false
    const watch = async () => {
        while (!over && !(wasLocked = await isLocked())) await wait(50)
        if (wasLocked) covered()
    }
    const watching = watch()

    // hyprlock reads its config only once, so it is replaced. Hyprland keeps everything hidden meanwhile.
    setOwnLook(running && wantsOwnConfig())
    replacing = false
    const checkScreens = debounce(500, async () => {
        if (over || replacing || ownLook.peek() || !isOutdated() || !(await canReplace())) return
        replacing = true
        await signal("TERM")
    })
    const stop = hstate.subscribe(checkScreens)

    // With several lock screens only the newest one is there, and its password unlocks. The others never end.
    const unlocked = async () => {
        await watching
        while (!over) {
            await wait(1000)
            if (!over && (await isUnlocked())) return
        }
    }

    try {
        for (let crashes = 0; ; ) {
            let fine = false
            if (running) {
                let open = false
                unlocked().then(() => (open = true))
                while (!open && (await isRunning())) await wait(1000)
            } else {
                const config = prepareConfig(crashes)
                setOwnLook(config === null)
                fine = await Promise.race([run(config, options, crashes ? {} : fontVariables()), unlocked().then(() => true)])
            }
            let still = await isLocked()
            if (still && crashes >= PLAIN_AFTER) {
                await wait(5000)
                still = await isLocked()
            }
            if (!still) {
                if (!fine && !running && !wasLocked && crashes++ < PLAIN_AFTER) continue
                over = true
                await watching
                return fine || running || wasLocked ? gone() : failed()
            }
            previewing = false
            await watching
            // Still locked, so it crashed, was replaced, or another one was faster.
            running = await isRunning()
            if (running) continue
            options = { fast: true }
            if (replacing) replacing = false
            else {
                console.error(`hyprlock ended without unlocking, see ${LOG}`)
                crashes++
            }
        }
    } finally {
        over = true
        stop()
    }
}

let ending = false

/** Makes a lock screen that asks for the password out of a preview. Resolves to whether it has to be locked again for that. */
export async function endPreview(): Promise<boolean> {
    // Whoever asked first locks again. A second time would lock the screen once more after you unlocked it.
    if (!previewing || ending) return false
    ending = true
    try {
        while (active && !(await isLocked())) await wait(50)
        if (active && (await canReplace())) {
            if (!replacing) {
                replacing = true
                await signal("TERM")
            }
            return false
        }
        if (active) await unlockHyprlock()
        while (active) await wait(50)
        return true
    } finally {
        ending = false
    }
}

/** Those that another lock screen replaced */
async function endLeftovers() {
    if (!(await isRunning())) return
    await wait(300)
    if (await isUnlocked()) await signal("KILL")
}

/** `restore` is for a lock screen that is gone, but still has to be there. */
export async function startHyprlock(options: Options, restore = false) {
    if (active) return
    active = true
    previewing = !!options.preview
    let next = options.failed
    try {
        const running = await hyprlockLocks()
        // Another program locked it.
        if (!running && !restore && (await isLocked())) return void (active = previewing = false)
        if (!running) await endLeftovers()
        await lookAfter({ ...options, gone: () => (next = options.gone), failed: () => {} }, running)
    } catch (e) {
        console.error("hyprlock:", e)
    }
    next()
    await endLeftovers()
    active = previewing = false
}
