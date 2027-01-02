// Small helpers: files, commands, timers and text.
import { execAsync } from "ags/process"
import GLib from "gi://GLib"
import Gio from "gi://Gio"

/** Set AGS_SHELL_SAFE=1 to try things without changing fans, power, screen modes, brightness or the login screen. */
export const SAFE_MODE = GLib.getenv("AGS_SHELL_SAFE") === "1"

export const HOME = GLib.get_home_dir()
/** What can be made again */
export const CACHE_DIR = `${GLib.get_user_cache_dir()}/ags-shell`
/** What belongs to the user: chats, tasks, web logins, own commands, and what was allowed */
export const STATE_DIR = `${GLib.get_user_state_dir()}/ags-shell`
/**
 * All of the configuration. Deleting it brings the defaults back, and nothing else is lost. People copy it from others, so only
 * use it through shared-folder.ts, check what you read (see check.ts) and never run it.
 */
export const CONFIG_DIR = `${GLib.get_user_config_dir()}/ags-shell`
export const HYPRLAND_CONFIG = `${GLib.get_user_config_dir()}/hypr/hyprland.lua`

/** Has another name in every language */
export const PICTURES = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) ?? `${HOME}/Pictures`

/** Where programs keep shared files such as icons and sounds, which differs between distributions. */
export const DATA_DIRS = [GLib.get_user_data_dir(), ...GLib.get_system_data_dirs()]

export function expandHome(path: string) {
    return path.startsWith("~") ? HOME + path.slice(1) : path
}

export function ensureDir(path: string) {
    if (!GLib.file_test(path, GLib.FileTest.IS_DIR)) {
        GLib.mkdir_with_parents(path, 0o755)
    }
}

/** A folder that other accounts on this PC can't look into, for chats, logins and settings. */
export function privateDir(path: string) {
    GLib.mkdir_with_parents(path, 0o700)
    GLib.chmod(path, 0o700)
}

export function exists(path: string) {
    return GLib.file_test(path, GLib.FileTest.EXISTS)
}

/** Synchronous read meant for tiny files such as sysfs attributes. */
export function readText(path: string): string | null {
    try {
        const [ok, bytes] = GLib.file_get_contents(path)
        return ok ? new TextDecoder().decode(bytes).trim() : null
    } catch {
        return null
    }
}

/** `follow` false = a link is replaced, and not the file that it points at. */
export function writeText(path: string, content: string, follow = true): boolean {
    const { PRIVATE, REPLACE_DESTINATION, NONE } = Gio.FileCreateFlags
    const flags = (path.startsWith(`${STATE_DIR}/`) ? PRIVATE : NONE) | (follow ? NONE : REPLACE_DESTINATION)
    let stream: Gio.FileOutputStream | null = null
    try {
        stream = Gio.File.new_for_path(path).replace(null, false, flags, null)
        stream.write_all(new TextEncoder().encode(content), null)
        stream.close(null)
        return true
    } catch (e) {
        // Closing would still put the incomplete file in place of the old one, unless it's cancelled.
        const cancelled = new Gio.Cancellable()
        cancelled.cancel()
        try {
            stream?.close(cancelled)
        } catch {
            /* always reports the cancellation */
        }
        console.error(`writeText(${path}):`, e)
        return false
    }
}

/** Writes to sysfs attributes, which can't be replaced like regular files. */
export function writeSysfs(path: string, content: string): boolean {
    if (SAFE_MODE) {
        console.log(`safe mode: not writing "${content}" to ${path}`)
        return true
    }
    try {
        const file = Gio.File.new_for_path(path)
        const stream = file.open_readwrite(null).get_output_stream()
        stream.write_all(new TextEncoder().encode(content), null)
        stream.close(null)
        return true
    } catch (e) {
        console.error(`writeSysfs(${path}):`, e)
        return false
    }
}

export function isWritable(path: string) {
    try {
        const info = Gio.File.new_for_path(path).query_info(
            Gio.FILE_ATTRIBUTE_ACCESS_CAN_WRITE,
            Gio.FileQueryInfoFlags.NONE,
            null,
        )
        return info.get_attribute_boolean(Gio.FILE_ATTRIBUTE_ACCESS_CAN_WRITE)
    } catch {
        return false
    }
}

/** Runs a command, never throws. Resolves to stdout or "" on failure. */
export async function sh(cmd: string | string[]): Promise<string> {
    try {
        return await execAsync(cmd)
    } catch (e) {
        console.error(`sh(${Array.isArray(cmd) ? cmd.join(" ") : cmd}):`, e)
        return ""
    }
}

export const shellQuote = (s: string) => GLib.shell_quote(s)

/** Fire-and-forget launch detached from the shell process. */
export function launch(cmd: string) {
    try {
        GLib.spawn_command_line_async(`setsid -f ${cmd}`)
    } catch (e) {
        console.error(`launch(${cmd}):`, e)
    }
}

/** Other kinds of addresses can start programs or open files, so links from outside may not use them. */
export const isWebLink = (url: string) => /^(https?:\/\/|mailto:)/i.test(url)

export function which(bin: string) {
    return GLib.find_program_in_path(bin) !== null
}

export function debounce<A extends unknown[]>(ms: number, fn: (...args: A) => void) {
    let id: number | null = null
    return (...args: A) => {
        if (id !== null) GLib.source_remove(id)
        id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            id = null
            fn(...args)
            return GLib.SOURCE_REMOVE
        })
    }
}

export function timeout(ms: number, fn: () => void) {
    return GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        fn()
        return GLib.SOURCE_REMOVE
    })
}

/** Resolves after this many milliseconds */
export const wait = (ms: number) => new Promise<void>((resolve) => void setTimeout(resolve, ms))

export const localNow = () => GLib.DateTime.new_now_local()

/** "1 file", "2 files" */
export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`

export function clamp(v: number, min: number, max: number) {
    return Math.min(max, Math.max(min, v))
}

export function ellipsize(text: string, max: number) {
    return text.length > max ? text.slice(0, max - 1) + "…" : text
}

export function formatDuration(seconds: number) {
    const s = Math.max(0, Math.floor(seconds))
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const sec = s % 60
    const mm = h > 0 ? String(m).padStart(2, "0") : String(m)
    return `${h > 0 ? h + ":" : ""}${mm}:${String(sec).padStart(2, "0")}`
}

export function relativeTime(unixSeconds: number, timeFormat = "%H:%M") {
    const now = localNow()
    const then = GLib.DateTime.new_from_unix_local(unixSeconds)
    const diff = Number(now.difference(then)) / 1_000_000
    if (diff < 60) return "now"
    if (diff < 3600) return `${Math.floor(diff / 60)}m`
    if (diff < 86400) return then.format(timeFormat)!
    return then.format("%d %b")!
}

/** First name of the user, for greetings. */
export function firstName() {
    const name = GLib.get_real_name()
    return name && name !== "Unknown" ? name.split(" ")[0] : GLib.get_user_name()
}
