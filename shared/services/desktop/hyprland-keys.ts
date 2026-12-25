// The shortcuts in hyprland.lua, which system/before.lua makes visible and changeable.
import GLib from "gi://GLib"
import { createState } from "gnim"
import { evalLua, luaStr } from "../../lib/hyprland"
import { canonical } from "../../lib/keys"
import { ensureDir, HYPR_DIR, readText, relocate, writeText } from "../../lib/util"
import { settings } from "../../settings/options"

const LIST = `${GLib.get_user_runtime_dir()}/ags-hypr-keys.json`
const CHANGES = `${HYPR_DIR}/changes.lua`

export type HyprKey = {
    id: string
    /** as written in hyprland.lua */
    keys: string
    /** "" when switched off */
    now: string
    /** a shortcut of the shell uses the same keys */
    taken: boolean
    /** dispatcher and its first argument */
    name: string
    arg: string | number | Record<string, unknown>
}

/** null when before.lua isn't loaded */
const [hyprKeys, setHyprKeys] = createState<HyprKey[] | null>(null)
export { hyprKeys }

let loading: Promise<void> = Promise.resolve()
/** Reads the list again. One after the other, because they share a file. */
export const loadHyprKeys = () => (loading = loading.then(readHyprKeys))

async function readHyprKeys() {
    GLib.unlink(LIST)
    await evalLua(`if ags_keys then ags_keys.save(${luaStr(LIST)}) end`)
    try {
        setHyprKeys(JSON.parse(readText(LIST) ?? "null"))
    } catch (e) {
        console.error("shortcut list:", e)
        setHyprKeys(null)
    }
}

const DIRECTIONS: Record<string, string> = { l: "left", r: "right", u: "up", d: "down" }
const NAMES: Record<string, string> = {
    "window.close": "Close the window",
    "window.kill": "Force the window to quit",
    "window.drag": "Drag a window",
    "window.resize": "Resize a window",
    "window.pin": "Pin the window",
    "window.center": "Center the window",
    "window.fullscreen": "Fullscreen",
    "window.pseudo": "Pseudo tiling",
    "window.cycle_next": "Next window",
    "window.swap": "Swap windows",
    "window.float": "Float or tile the window",
    "exit": "Leave Hyprland",
    "group.toggle": "Group windows",
    "group.next": "Next window in the group",
    "group.prev": "Previous window in the group",
    "function": "Own Lua function",
}

/**
 * What a shortcut does, written the same way as in shortcuts.ts, to find out that both mean the same:
 * "run <command>", "go <workspace>" or "move <workspace>".
 */
export function purposeOf({ name, arg }: HyprKey): string {
    if (name === "exec_cmd") return `run ${String(arg).trim()}`
    if (name === "workspace.toggle_special") return `go special:${arg}`
    if (typeof arg !== "object" || arg.workspace === undefined) return ""
    if (name === "focus") return `go ${arg.workspace}`
    return name === "window.move" ? `move ${arg.workspace}` : ""
}

function workspaceName(ws: unknown) {
    const text = String(ws)
    const step = text.match(/^[a-z]*([+-])1$/)
    if (step) return step[1] === "+" ? "the next workspace" : "the previous workspace"
    return text.startsWith("special") ? `magic workspace ${text.slice(8)}`.trim() : `workspace ${text}`
}

export function describeKey({ name, arg }: HyprKey): string {
    const options = typeof arg === "object" ? arg : {}
    if (name === "exec_cmd" || name === "exec_raw") {
        const command = String(arg)
        if (/^playerctl play-pause/.test(command)) return "Play or pause music"
        if (/^playerctl next/.test(command)) return "Next song"
        if (/^playerctl previous/.test(command)) return "Previous song"
        if (/set-volume.*\+/.test(command)) return "Louder"
        if (/set-volume.*-/.test(command)) return "Quieter"
        if (/set-mute.*SOURCE/.test(command)) return "Mute the microphone"
        if (/set-mute/.test(command)) return "Mute"
        if (/^ags request brightness (up|down)/.test(command)) return command.includes(" up ") ? "Brighter" : "Darker"
        if (/hyprshutdown|hl\.dsp\.exit/.test(command)) return "Leave Hyprland"
        return `Run ${command}`
    }
    if (options.workspace !== undefined) {
        const place = workspaceName(options.workspace)
        return name.startsWith("window") ? `Move the window to ${place}` : `Go to ${place}`
    }
    if (options.direction !== undefined) {
        const direction = DIRECTIONS[String(options.direction)] ?? String(options.direction)
        return name === "focus" ? `Focus ${direction}` : `Move the window ${direction}`
    }
    if (name === "workspace.toggle_special") return `Open magic workspace ${arg}`
    if (name === "layout") return `Layout: ${arg}`
    return NAMES[name] ?? name.replace(/[._]/g, " ")
}

export function keyGroup(k: HyprKey): "Programs" | "Windows" | "Workspaces" | "Sound and brightness" {
    if (/^XF86(Audio|MonBrightness)/i.test(k.keys)) return "Sound and brightness"
    if (typeof k.arg === "object" && k.arg.workspace !== undefined) return "Workspaces"
    if (k.name.startsWith("exec") || k.name === "exit" || k.name === "function") return "Programs"
    return k.name.startsWith("workspace") ? "Workspaces" : "Windows"
}

type Changes = Record<string, string | undefined>

/** Writes the changes for the next start of Hyprland. True when the file was different. */
function writeChanges(all: Changes) {
    const lines = Object.entries(all).map(([id, keys]) => `\t[${luaStr(id)}] = ${luaStr(keys ?? "")},\n`)
    const text =
        "-- Generated by ags-shell, see system/before.lua. Change shortcuts in the Customize window instead of here.\n" +
        `return {\n${lines.join("")}}\n`
    if (text.trim() === readText(CHANGES)) return false
    ensureDir(HYPR_DIR)
    writeText(CHANGES, text)
    return true
}

/** Replaces all changes, and applies those that are different from `before`. */
export async function setHyprChanges(all: Changes, before: Changes = settings.hyprShortcuts.peek()) {
    settings.hyprShortcuts.set(all)
    writeChanges(all)
    const ids = [...new Set([...Object.keys(before), ...Object.keys(all)])].filter((id) => before[id] !== all[id])
    const calls = ids.map((id) => `ags_keys.change(${luaStr(id)}, ${all[id] === undefined ? "nil" : luaStr(all[id]!)})`)
    if (calls.length) await evalLua(`if ags_keys then ${calls.join(" ")} end`)
    await loadHyprKeys()
}

/** Older versions wrote them next to hyprland.lua. */
function moveOldFiles() {
    ensureDir(HYPR_DIR)
    for (const name of ["binds.lua", "changes.lua", "colors.lua"]) {
        const old = `${GLib.get_user_config_dir()}/hypr/ags/${name}`
        if (relocate(old, `${HYPR_DIR}/${name}`) !== old) GLib.unlink(old)
    }
}

/** At the start: settings.json counts, also when it was copied from another PC. */
export async function initHyprKeys() {
    moveOldFiles()
    if (writeChanges(settings.hyprShortcuts.peek())) await setHyprChanges(settings.hyprShortcuts.peek(), {})
    else await loadHyprKeys()
}

/** Sets the keys of a shortcut, "" to switch it off. */
export function changeHyprKey(id: string, keys: string) {
    const original = hyprKeys.peek()?.find((k) => k.id === id)?.keys
    const { [id]: _, ...rest } = settings.hyprShortcuts.peek()
    const same = original !== undefined && canonical(original) === canonical(keys)
    return setHyprChanges(same ? rest : { ...rest, [id]: keys })
}

const usedBy = (keys: string) => {
    const wanted = canonical(keys)
    return (hyprKeys() ?? []).filter((k) => k.now && canonical(k.now) === wanted)
}

/** What hyprland.lua uses these keys for, unless a shortcut of the shell replaces it. */
export const hyprKeyUser = (keys: string) => usedBy(keys).find((k) => !k.taken) ?? null

/** Switches off what hyprland.lua has on these keys. */
export async function releaseHyprKey(keys: string, except: string) {
    for (const k of usedBy(keys)) if (k.id !== except) await changeHyprKey(k.id, "")
}
