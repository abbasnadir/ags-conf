// Talking to Hyprland: live state (hstate), actions (dsp) and config changes.
import AstalHyprland from "gi://AstalHyprland"
import { createState } from "gnim"
import { oneLine } from "./outside-text"
import { debounce } from "./util"

export const hypr = AstalHyprland.get_default()

export function luaStr(value: string) {
    // Everything that could end the text or the line. Three digits, so that a number after it isn't part of it.
    return `"${value.replace(/[\\"\x00-\x1f\x7f]/g, (c) => `\\${String(c.charCodeAt(0)).padStart(3, "0")}`)}"`
}

export function lua(value: string | number | boolean) {
    return typeof value === "string" ? luaStr(value) : String(value)
}

function message(msg: string): Promise<string> {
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

function parse(answer: string): unknown {
    try {
        return answer ? JSON.parse(answer) : null
    } catch {
        return null
    }
}

export async function json<T>(what: string) {
    return parse(await message(`j/${what}`)) as T | null
}

export function dispatch(expr: string) {
    return message(`dispatch ${expr}`)
}

export function evalLua(code: string) {
    return message(`eval ${code}`)
}

/** Reads hyprland.lua again, which drops everything that was changed at runtime. */
export function reloadConfig() {
    return message("reload")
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

export type MonitorInfo = HMonitor & {
    refreshRate: number
    availableModes: string[]
    vrr: boolean
    currentFormat: string
    mirrorOf: string
    colorManagementPreset: string
    sdrBrightness: number
    sdrSaturation: number
}

/** "1920x1080@144.00Hz" -> "1920x1080@144.00" */
const plainMode = (mode: string) => mode.replace(/Hz$/, "")
const rate = (mode: string) => Number(mode.split("@")[1]?.replace("Hz", "") ?? 0)

export async function monitorModes() {
    const list = (await json<MonitorInfo[]>("monitors")) ?? []
    return list.map((m) => ({ name: m.name, modes: m.availableModes.map(plainMode) }))
}

/** The mode for this speed, "" when the screen has none that fits. `wanted` counts more, if the screen has it. */
export function modeFor(mon: MonitorInfo, speed: "high" | "low", wanted: string) {
    // Anything else could leave you with a black screen.
    if (mon.availableModes.map(plainMode).includes(wanted)) return wanted
    const modes = mon.availableModes
        .filter((m) => m.startsWith(`${mon.width}x${mon.height}@`))
        .sort((a, b) => rate(a) - rate(b))
    // below ~60 Hz a screen feels broken rather than economical
    return plainMode((speed === "high" ? modes.at(-1) : (modes.find((m) => rate(m) >= 59) ?? modes.at(-1))) ?? "")
}

/** Switches the refresh rate, keeping resolution, position and scale unless `mode` says otherwise. */
export async function setRefresh(output: string, speed: "high" | "low", mode: string) {
    const list = (await json<MonitorInfo[]>("monitors")) ?? []
    const mon = output ? list.find((m) => m.name === output) : (list.find((m) => /^(eDP|LVDS|DSI)/.test(m.name)) ?? list[0])
    if (!mon || (mon.mirrorOf ?? "none") !== "none") return
    mode = modeFor(mon, speed, mode)
    const current = `${mon.width}x${mon.height}@`
    if (!mode || (mode.startsWith(current) && Math.abs(rate(mode) - mon.refreshRate) < 1)) return
    // Whatever isn't mentioned goes back to its default.
    const keep = [`position = "${mon.x}x${mon.y}"`, `scale = ${mon.scale}`, `transform = ${mon.transform}`]
    if (mon.vrr) keep.push("vrr = 1")
    if (/2101010|16161616/.test(mon.currentFormat ?? "")) keep.push("bitdepth = 10")
    if (mon.colorManagementPreset && mon.colorManagementPreset !== "srgb") {
        keep.push(
            `cm = ${luaStr(mon.colorManagementPreset)}`,
            `sdrbrightness = ${mon.sdrBrightness}`,
            `sdrsaturation = ${mon.sdrSaturation}`,
        )
    }
    await evalLua(`hl.monitor({ output = ${luaStr(mon.name)}, mode = ${luaStr(mode)}, ${keep.join(", ")} })`)
}

// ---------------------------------------------------------------------------
// Snapshot store. AstalHyprland doesn't notify geometry changes, so we keep our
// own copy of clients/workspaces/monitors from the JSON IPC, refreshed (debounced)
// on relevant socket events. One refresh = 3 IPC round-trips.
// ---------------------------------------------------------------------------

/** Only numbered ones have an id. The address is what the others were created as, `name` is what they are called now. */
type WorkspaceInfo = { id?: number; address?: string; name: string }

/** What settings and dispatchers call a workspace: "3", "name:mail" or "special:magic" */
export function refOf({ id, name, address = name }: WorkspaceInfo): string {
    if (name.startsWith("special:")) return name
    return id && id > 0 ? String(id) : `name:${address.replace(/^name:/, "")}`
}

export interface HClient {
    address: string
    class: string
    title: string
    at: [number, number]
    size: [number, number]
    workspace: WorkspaceInfo
    monitor: number
    floating: boolean
    fullscreen: number
    pid: number
    focusHistoryID: number
    hidden?: boolean
    mapped?: boolean
}

interface HWorkspace extends WorkspaceInfo {
    /** stays without windows */
    ispersistent?: boolean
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
    activeWorkspace: WorkspaceInfo
    /** its name is empty when none is open */
    specialWorkspace: WorkspaceInfo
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

let lastAnswer = ""

async function refresh() {
    const answers = await Promise.all(["clients", "workspaces", "monitors", "activewindow"].map((w) => message(`j/${w}`)))
    // Many events change nothing that we show, and every new state redraws the workspaces.
    const answer = answers.join("\n")
    if (answer === lastAnswer) return
    lastAnswer = answer
    const [clients, workspaces, monitors, active] = answers.map(parse) as [
        HClient[] | null,
        HWorkspace[] | null,
        HMonitor[] | null,
        { address?: string } | null,
    ]
    setState({
        clients: (clients ?? []).filter((c) => c.mapped !== false && !c.hidden).map((c) => ({ ...c, title: oneLine(c.title) })),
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
export function focusedMonitorName() {
    return state.peek().monitors.find((m) => m.focused)?.name ?? ""
}
