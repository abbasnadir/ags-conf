// The shortcuts in hyprland.lua, which system/before.lua makes visible and changeable.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createComputed, createState } from "gnim"
import { evalLua, json, luaStr, reloadConfig } from "../../lib/hyprland"
import { canonical } from "../../lib/keys"
import { debounce, readText } from "../../lib/util"
import { settings } from "../../settings/options"
import { removeOldFiles, writeChanges } from "./hyprland-file"

const LIST = `${GLib.get_user_runtime_dir()}/ags-hypr-keys.json`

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
    /** where it is written */
    file: string
    line: number
    /** the description it has in the file */
    label?: string
    /** text of a Lua function */
    code?: string
    /** the one it only works in */
    submap?: string
}

/** null when before.lua isn't loaded */
const [hyprKeys, setHyprKeys] = createState<HyprKey[] | null>(null)
export { hyprKeys }
/** Those that only work in a submap, which can't be changed here */
const [submapKeys, setSubmapKeys] = createState<HyprKey[]>([])
export { submapKeys }

const reload = debounce(300, async () => {
    const option = await json<{ bool?: boolean; int?: number }>("getoption misc.disable_autoreload")
    if (!option?.bool && !option?.int) reloadConfig()
})

let watched = ""
let monitors: Gio.FileMonitor[] = []

/** Hyprland reloads by itself when its config changes, but not for files that this loads with `dofile`. */
function watch(files: string[]) {
    if (watched === files.sort().join("\n")) return
    watched = files.join("\n")
    monitors.forEach((m) => m.cancel())
    const { CHANGES_DONE_HINT, RENAMED, MOVED_IN } = Gio.FileMonitorEvent
    monitors = files.map((path) => {
        const monitor = Gio.File.new_for_path(path).monitor_file(Gio.FileMonitorFlags.WATCH_MOVES, null)
        monitor.connect("changed", (_, _file, _other, event) => {
            if (event === CHANGES_DONE_HINT || event === RENAMED || event === MOVED_IN) reload()
        })
        return monitor
    })
}

let loading: Promise<void> = Promise.resolve()
/** Reads the list again. One after the other, because they share a file. */
export const loadHyprKeys = () => (loading = loading.then(readHyprKeys))

async function readHyprKeys() {
    GLib.unlink(LIST)
    await evalLua(`if ags_keys then ags_keys.save(${luaStr(LIST)}) end`)
    try {
        const all: { keys: HyprKey[]; files: string[] } | null = JSON.parse(readText(LIST) ?? "null")
        // Nobody can press the lid as a new key, so it doesn't belong in the list.
        setHyprKeys(all && all.keys.filter((k) => !k.submap && !/^switch:/i.test(k.keys)))
        setSubmapKeys((all?.keys ?? []).filter((k) => k.submap))
        watch(all?.files ?? [])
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

const luaText = (v: unknown): string =>
    typeof v === "object" && v !== null
        ? `{ ${Object.entries(v).map(([k, x]) => `${k} = ${luaText(x)}`).join(", ")} }`
        : typeof v === "string"
          ? JSON.stringify(v)
          : String(v)

/** What it really runs, as it is written in the file */
export function codeOf({ name, arg, code }: HyprKey): string {
    if (name.startsWith("exec")) return String(arg)
    return name === "function" ? (code ?? "Lua code in your hyprland.lua") : `hl.dsp.${name}(${arg === "" ? "" : luaText(arg)})`
}

function workspaceName(ws: unknown) {
    const text = String(ws)
    const step = text.match(/^[a-z]*([+-])1$/)
    if (step) return step[1] === "+" ? "the next workspace" : "the previous workspace"
    return text.startsWith("special") ? `magic workspace ${text.slice(8)}`.trim() : `workspace ${text.replace(/^name:/, "")}`
}

export function describeKey({ name, arg, label, code = "" }: HyprKey): string {
    if (label?.trim()) return label.trim()
    if (name === "function") {
        const own = code.match(/^function\s+(?:\w+[.:])*(\w+)/)?.[1]
        const command = code.match(/exec_cmd\(\s*(["'])(.+?)\1/)?.[2]
        // "take_screenshot" and "takeScreenshot" are both "Take screenshot"
        if (own) return own.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_+/g, " ").trim().toLowerCase().replace(/^./, (c) => c.toUpperCase())
        return command ? `Run ${command}` : "Lua function"
    }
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
    if (name === "submap") return arg === "reset" ? "Leave the submap" : `Submap ${arg}`
    return NAMES[name] ?? name.replace(/[._]/g, " ")
}

export function keyGroup(k: HyprKey): "Your commands" | "Windows" | "Workspaces" | "Sound and brightness" {
    if (/^XF86(Audio|MonBrightness)/i.test(k.keys)) return "Sound and brightness"
    if (typeof k.arg === "object" && k.arg.workspace !== undefined) return "Workspaces"
    if (k.name.startsWith("exec") || k.name === "exit" || k.name === "function") return "Your commands"
    return k.name.startsWith("workspace") ? "Workspaces" : "Windows"
}

type Changes = Record<string, string | undefined>

/** Replaces all changes, and applies those that are different from `before`. */
export async function setHyprChanges(all: Changes, before: Changes = settings.hyprShortcuts.peek()) {
    // Saving is an answer to the question about changes from somebody else.
    if (all !== settings.hyprShortcuts.peek()) settings.hyprShortcuts.set(all)
    all = settings.hyprShortcuts.peek()
    writeChanges(all)
    const ids = [...new Set([...Object.keys(before), ...Object.keys(all)])].filter((id) => before[id] !== all[id])
    const calls = ids.map((id) => `ags_keys.change(${luaStr(id)}, ${all[id] === undefined ? "nil" : luaStr(all[id]!)})`)
    if (calls.length) await evalLua(`if ags_keys then ${calls.join(" ")} end`)
    await loadHyprKeys()
}

/** At the start: shortcuts.json counts, also when it was copied from another PC. */
export async function initHyprKeys() {
    removeOldFiles()
    if (writeChanges(settings.hyprShortcuts.peek())) await setHyprChanges(settings.hyprShortcuts.peek(), {})
    else await loadHyprKeys()
    await forgetGone()
}

/** Id without what tells two with the same keys apart */
const plainId = (id: string) => id.split(" @")[0]

/**
 * Forgets what was changed about lines that aren't in the file anymore, or the same keys would be off for no visible
 * reason when somebody writes them there again.
 */
async function forgetGone() {
    const there = new Set(hyprKeys.peek()?.map((k) => plainId(k.id)))
    const changes = Object.entries(settings.hyprShortcuts.peek())
    const kept = changes.filter(([id]) => there.has(plainId(id)))
    if (!there.size || kept.length === changes.length) return
    // With a mistake in the file, lines can be missing that are still there.
    const errors = await json<string[]>("configerrors")
    if (errors && !errors.some(Boolean)) await setHyprChanges(Object.fromEntries(kept))
}

/** After the file was saved */
export async function hyprKeysSaved() {
    await loadHyprKeys()
    await forgetGone()
}

/** Sets the keys of a shortcut, "" to switch it off. */
export function changeHyprKey(id: string, keys: string) {
    const original = hyprKeys.peek()?.find((k) => k.id === id)?.keys
    const { [id]: _, ...rest } = settings.hyprShortcuts.peek()
    // From before its keys were in the file twice. Without a change of its own, that one would count again.
    const older = id.includes(" @") && plainId(id) in rest
    const same = !older && original !== undefined && canonical(original) === canonical(keys)
    return setHyprChanges(same ? rest : { ...rest, [id]: keys })
}

const byKeys = createComputed(() => {
    const all = new Map<string, HyprKey[]>()
    for (const k of hyprKeys() ?? []) if (k.now) all.set(canonical(k.now), [...(all.get(canonical(k.now)) ?? []), k])
    return all
})
// It is asked for every shortcut, and only kept while somebody listens.
byKeys.subscribe(() => {})

/** What hyprland.lua has on these keys, also when the shell replaces it */
export const usedBy = (keys: string) => byKeys().get(canonical(keys)) ?? []

/** Whether it locks the screen */
export const locks = (k: HyprKey) => /\b(hyprlock|swaylock|gtklock|waylock|lock-session)\b|\bags request lock\b/.test(codeOf(k))

/** Whether these changes are about a line that is in the file */
export const isInFile = (id: string) => (hyprKeys() ?? []).some((k) => plainId(k.id) === plainId(id))

/** Deleted in Customize, but still written in your config */
export const leftovers = hyprKeys((all) => (all ?? []).filter((k) => k.now === "" && k.line > 0))

export const bringBack = (k: HyprKey) => changeHyprKey(k.id, k.keys)

/** What hyprland.lua uses these keys for, unless a shortcut of the shell replaces it. */
export const hyprKeyUser = (keys: string) => usedBy(keys).find((k) => !k.taken) ?? null

/** Switches off what hyprland.lua has on these keys. */
export async function releaseHyprKey(keys: string, except: string) {
    for (const k of usedBy(keys)) if (k.id !== except) await changeHyprKey(k.id, "")
}
