// Hyprland 0.57 uses a Lua config: `dispatch` takes a Lua dispatcher expression and
// `keyword` is gone (runtime config goes through `eval`). Everything that talks to
// Hyprland goes through here so the rest of the shell doesn't care about the syntax.
import AstalHyprland from "gi://AstalHyprland"
import { createState } from "gnim"
import { debounce } from "./util"

export const hypr = AstalHyprland.get_default()

export function luaStr(value: string) {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`
}

function lua(value: string | number | boolean) {
    return typeof value === "string" ? luaStr(value) : String(value)
}

export function message(msg: string): Promise<string> {
    return new Promise((resolve) => {
        hypr.message_async(msg, (_, res) => {
            try {
                resolve(hypr.message_finish(res))
            } catch (e) {
                console.error(`hyprland ipc "${msg}":`, e)
                resolve("")
            }
        })
    })
}

export async function json<T>(what: string): Promise<T | null> {
    const out = await message(`j/${what}`)
    try {
        return out ? (JSON.parse(out) as T) : null
    } catch {
        return null
    }
}

export function dispatch(expr: string) {
    return message(`dispatch ${expr}`)
}

export function evalLua(code: string) {
    return message(`eval ${code}`)
}

export const dsp = {
    focusWorkspace: (ws: number | string) => dispatch(`hl.dsp.focus({ workspace = ${lua(ws)} })`),
    toggleSpecial: (name: string) =>
        dispatch(`hl.dsp.workspace.toggle_special(${luaStr(name.replace(/^special:/, ""))})`),
    focusWindow: (address: string) =>
        dispatch(`hl.dsp.focus({ window = ${luaStr(`address:${address}`)} })`),
    closeWindow: (address: string) =>
        dispatch(`hl.dsp.window.close({ window = ${luaStr(`address:${address}`)} })`),
    moveWindow: (address: string, ws: number | string) =>
        dispatch(
            `hl.dsp.window.move({ window = ${luaStr(`address:${address}`)}, workspace = ${lua(ws)}, follow = false })`,
        ),
    exec: (cmd: string) => dispatch(`hl.dsp.exec_cmd(${luaStr(cmd)})`),
    exit: () => dispatch("hl.dsp.exit()"),
}

/** Apply runtime config, e.g. setConfig("decoration = { blur = { enabled = false } }") */
export function setConfig(table: string) {
    return evalLua(`hl.config({ ${table} })`)
}

export function setMonitorMode(output: string, mode: string) {
    return evalLua(
        `hl.monitor({ output = ${luaStr(output)}, mode = ${luaStr(mode)}, position = "auto", scale = 1 })`,
    )
}

// ---------------------------------------------------------------------------
// Snapshot store. AstalHyprland doesn't notify geometry changes, so we keep our
// own copy of clients/workspaces/monitors from the JSON IPC, refreshed (debounced)
// on relevant socket events. One refresh = 3 IPC round-trips.
// ---------------------------------------------------------------------------

export interface HClient {
    address: string
    class: string
    title: string
    at: [number, number]
    size: [number, number]
    workspace: { id: number; name: string }
    monitor: number
    floating: boolean
    fullscreen: number
    pid: number
    focusHistoryID: number
    hidden?: boolean
    mapped?: boolean
}

export interface HWorkspace {
    id: number
    name: string
    monitor: string
    monitorID: number
    windows: number
}

export interface HMonitor {
    id: number
    name: string
    width: number
    height: number
    x: number
    y: number
    scale: number
    transform: number
    reserved: [number, number, number, number]
    focused: boolean
    activeWorkspace: { id: number; name: string }
    specialWorkspace: { id: number; name: string }
}

export interface HState {
    clients: HClient[]
    workspaces: HWorkspace[]
    monitors: HMonitor[]
    activeAddress: string
}

const [state, setState] = createState<HState>({
    clients: [],
    workspaces: [],
    monitors: [],
    activeAddress: "",
})
export const hstate = state

async function refresh() {
    const [clients, workspaces, monitors, active] = await Promise.all([
        json<HClient[]>("clients"),
        json<HWorkspace[]>("workspaces"),
        json<HMonitor[]>("monitors"),
        json<{ address?: string }>("activewindow"),
    ])
    setState({
        clients: (clients ?? []).filter((c) => c.mapped !== false && !c.hidden),
        workspaces: workspaces ?? [],
        monitors: monitors ?? [],
        activeAddress: active?.address ?? "",
    })
}

const queueRefresh = debounce(40, refresh)

const REFRESH_EVENTS = new Set([
    "workspace",
    "workspacev2",
    "focusedmon",
    "focusedmonv2",
    "activewindowv2",
    "openwindow",
    "closewindow",
    "movewindow",
    "movewindowv2",
    "createworkspace",
    "createworkspacev2",
    "destroyworkspace",
    "destroyworkspacev2",
    "moveworkspace",
    "moveworkspacev2",
    "renameworkspace",
    "activespecial",
    "activespecialv2",
    "changefloatingmode",
    "fullscreen",
    "monitoradded",
    "monitoraddedv2",
    "monitorremoved",
    "monitorremovedv2",
    "minimized",
    "configreloaded",
])

hypr.connect("event", (_, name: string) => {
    if (REFRESH_EVENTS.has(name)) queueRefresh()
})

refresh()

/** Force an update, e.g. after a layout change that emits no event. */
export const refreshHyprState = queueRefresh

export function focusedMonitorName() {
    return state.peek().monitors.find((m) => m.focused)?.name ?? ""
}
