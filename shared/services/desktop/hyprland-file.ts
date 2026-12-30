// Compiles shortcuts and colors into one Lua file for Hyprland, so that they also work before the shell runs.
//
// The file only holds data. system/before.lua and system/shell.lua read it without giving it anything to call, and
// decide themselves what each kind of shortcut does. It isn't in ~/.config/ags-shell, because any program and any
// copied folder can change that. Everything is checked again here, whatever settings.json said.
import GLib from "gi://GLib"
import { Check, either, keys as shortcutKeys, line, matching, text } from "../../lib/check"
import { parseHex } from "../../lib/color"
import { lua } from "../../lib/hyprland"
import { sharedPath } from "../../lib/shared-folder"
import { CACHE_DIR, privateDir, readText, writeText } from "../../lib/util"
import { magicName, workspaceRef } from "../../settings/schema"

const FILE = `${CACHE_DIR}/hyprland.lua`

type Arg = string | number
/** What a shortcut does: ask the shell for something, run a command, go or move a window to a workspace, or change volume or brightness */
export type Does = { kind: "request" | "run" | "go" | "magic" | "move" | "level"; arg: Arg }

const number: Check<Arg> = (v) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined)
const special: Check<Arg> = (v) => (typeof v === "string" && v.startsWith("special:") && magicName(v.slice(8)) ? v : undefined)

const named: Check<Arg> = (v) => (typeof v === "string" && v.startsWith("name:") ? workspaceRef(v) : undefined)

/** Has to fit the kinds in system/shell.lua */
const KINDS: Record<Does["kind"], { check: Check<Arg>; code: (arg: string) => string }> = {
    request: { check: matching(/^[a-z]+(-[a-z]+)*( [a-z]+)*$/), code: (arg) => `hl.dsp.exec_cmd("ags request " .. ${arg})` },
    run: { check: text, code: (arg) => `hl.dsp.exec_cmd(${arg})` },
    go: { check: either(number, named), code: (arg) => `hl.dsp.focus({ workspace = ${arg} })` },
    magic: { check: magicName, code: (arg) => `hl.dsp.workspace.toggle_special(${arg})` },
    move: { check: either(either(number, named), special), code: (arg) => `hl.dsp.window.move({ workspace = ${arg} })` },
    // What it runs is in system/shell.lua, which may not be loaded.
    level: { check: matching(/^[a-z]+ [a-z]+$/), code: (arg) => `(ags_level or function() end)(${arg})` },
}

export const codeOfDoes = ({ kind, arg }: Does) => KINDS[kind].code(lua(arg))

export type Bind = { keys: string; line: string; code: string }

/** Same in system/shell.lua: these also work on the lock screen, whatever command is on them. */
const LOCKED = /^XF86(Audio(RaiseVolume|LowerVolume|Mute|MicMute|Play|Pause|Stop|Next|Prev)|MonBrightness(Up|Down))$/i
const REPEATING = /Volume$|Brightness/i

/** Null when something about it isn't right. `code` is for changing it while Hyprland runs. */
export function compileBind(keys: string, { kind, arg }: Does): Bind | null {
    const [k, a] = [shortcutKeys(keys), KINDS[kind].check(arg)]
    if (!k || a === undefined) {
        console.warn("not a usable shortcut:", keys, kind, arg)
        return null
    }
    const opts = kind === "run" && LOCKED.test(k) ? `, { locked = true, repeating = ${REPEATING.test(k)} }` : ""
    return { keys: k, line: `{ ${lua(k)}, "${kind}", ${lua(a)} }`, code: `bind(${lua(k)}, ${KINDS[kind].code(lua(a))}${opts})` }
}

const before = readText(FILE) ?? ""

/** Shortcuts that Hyprland has already loaded: keys -> line */
export const loadedBinds = () => new Map([...before.matchAll(/^\t\t(\{ "([^"]+)", .*\}),$/gm)].map(([, line, keys]) => [keys, line]))

const table = (name: string, lines: string[]) => [`\t${name} = {`, ...lines.map((l) => `\t\t${l},`), "\t},"].join("\n")

const parts = { colors: "", changes: "", binds: "" }
let written = before

function write() {
    // An incomplete file would take shortcuts away at the next login.
    if (!parts.changes || !parts.binds) return
    const content = [
        "-- Made by the AGS shell from your settings and written again whenever they change, so don't edit it.",
        "-- Change shortcuts in the Customize window instead.",
        "return {",
        ...Object.values(parts).filter(Boolean),
        "}",
    ].join("\n")
    if (content === written) return
    privateDir(CACHE_DIR)
    if (writeText(FILE, content + "\n")) written = content
}

export function writeBinds(binds: Bind[]) {
    parts.binds = table("binds", binds.map((b) => b.line))
    write()
}

/** Changed shortcuts of hyprland.lua, by their id. True when Hyprland hasn't loaded these yet. */
export function writeChanges(changes: Record<string, string | undefined>) {
    const usable = Object.entries(changes).filter(([id, keys]) => line(id) !== undefined && shortcutKeys(keys) !== undefined)
    parts.changes = table("changes", usable.map(([id, keys]) => `[${lua(id)}] = ${lua(keys!)}`))
    write()
    return !before.includes(parts.changes)
}

/** Null for the ones in hyprland.lua */
export function writeColors(colors: Record<string, string> | null) {
    const usable = Object.entries(colors ?? {}).filter(([name, hex]) => /^\w+$/.test(name) && parseHex(hex))
    parts.colors = colors ? table("colors", usable.map(([name, hex]) => `${name} = ${lua(parseHex(hex)!.slice(1))}`)) : ""
    write()
}

/** Older versions wrote Lua next to the settings and next to hyprland.lua. Nothing loads it anymore. */
export function removeOldFiles() {
    const shared = sharedPath("hyprland")
    for (const dir of [shared, `${GLib.get_user_config_dir()}/hypr/ags`]) {
        if (!dir) continue
        for (const name of ["binds.lua", "changes.lua", "colors.lua"]) GLib.unlink(`${dir}/${name}`)
    }
    if (shared) GLib.rmdir(shared)
}
