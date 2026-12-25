// Keyboard shortcuts set in Customize. They are written to ~/.config/hypr/ags/binds.lua, which
// shell.lua loads when Hyprland starts, and applied to the running Hyprland right away.
import { evalLua, json, luaStr } from "../../lib/hyprland"
import { debounce, ensureDir, HOME, readText, writeText } from "../../lib/util"
import { settings } from "../../settings/options"
import { WorkspaceLook } from "../../settings/types"

const FILE = `${HOME}/.config/hypr/ags/binds.lua`

export const ACTIONS = [
    { id: "launcher", label: "App launcher", keys: "SUPER + R", request: "launcher" },
    { id: "overview", label: "Workspace overview", keys: "SUPER + TAB", request: "overview" },
    { id: "sidebar", label: "Sidebar", keys: "SUPER + N", request: "sidebar" },
    { id: "laptop", label: "Fans and performance", keys: "XF86Launch2", request: "sidebar laptop" },
    { id: "ai", label: "AI chat", keys: "SUPER + SHIFT + code:201", request: "ai" },
    { id: "settings", label: "Customize", keys: "SUPER + comma", request: "settings" },
    { id: "wallpaper", label: "Wallpapers", keys: "SUPER + W", request: "wallpaper" },
    { id: "random-wallpaper", label: "Random wallpaper", keys: "SUPER + SHIFT + W", request: "wallpaper random" },
    { id: "theme", label: "Switch dark / light", keys: "", request: "theme toggle" },
    { id: "screenshot", label: "Screenshot an area", keys: "Print", request: "screenshot region" },
    { id: "screenshot-screen", label: "Screenshot the screen", keys: "SHIFT + Print", request: "screenshot screen" },
    { id: "lock", label: "Lock", keys: "SUPER + L", request: "lock" },
    { id: "session", label: "Power menu", keys: "SUPER + ESCAPE", request: "session" },
    { id: "sleep", label: "Sleep", keys: "", request: "power sleep" },
    { id: "hibernate", label: "Hibernate", keys: "", request: "power hibernate" },
    { id: "screen-off", label: "Turn the screen off", keys: "", request: "screen off" },
    { id: "caffeine", label: "Keep awake", keys: "", request: "caffeine" },
    { id: "logout", label: "Log out", keys: "", request: "power logout" },
    { id: "reboot", label: "Restart", keys: "", request: "power reboot" },
    { id: "poweroff", label: "Shut down", keys: "", request: "power poweroff" },
    { id: "media", label: "Music player", keys: "", request: "media" },
]

const MODS = ["SUPER", "CTRL", "ALT", "SHIFT"]
const MOD_ALIASES: Record<string, string> = { WIN: "SUPER", META: "SUPER", MOD4: "SUPER", CONTROL: "CTRL" }
const MOD_BITS: Record<string, number> = { SHIFT: 1, CTRL: 4, ALT: 8, SUPER: 64 }

/** "win+shift + s" -> "SUPER + SHIFT + s". Null when it isn't a usable shortcut. */
export function parseKeys(text: string): string | null {
    const parts = text.split("+").map((p) => p.trim()).filter(Boolean)
    const key = parts.pop()
    if (!key || !/^(code:\d+|[\w]+)$/.test(key)) return null
    const mods = parts.map((p) => MOD_ALIASES[p.toUpperCase()] ?? p.toUpperCase())
    if (mods.some((m) => !MODS.includes(m)) || MODS.includes(key.toUpperCase())) return null
    // Letters, Enter and so on would become unusable for typing without Super, Ctrl or Alt.
    if (!mods.some((m) => m !== "SHIFT") && !/^(F\d+|XF86\w+|Print|Pause|Menu|Scroll_Lock|code:\d+)$/.test(key)) return null
    return [...MODS.filter((m) => mods.includes(m)), key.length === 1 ? key.toUpperCase() : key].join(" + ")
}

/** Same string for every spelling of a shortcut. */
export const canonical = (keys: string) => (parseKeys(keys) ?? keys).toLowerCase()

export function prettyKeys(keys: string) {
    return keys
        .replace("SHIFT + code:201", "Copilot key")
        .replace("SUPER + Copilot", "Copilot")
        .replace("XF86Launch2", "Omen key (Launch2)")
        .replace("XF86", "")
        .replace(/\bcomma$/, ",")
        .replace(/\b(SUPER|CTRL|ALT|SHIFT|TAB|ESCAPE)\b/g, (m) => m[0] + m.slice(1).toLowerCase())
}

interface Bind {
    keys: string
    label: string
    lua: string
}

const actionKeys = (id: string) =>
    settings.shortcuts.peek()[id] ?? ACTIONS.find((a) => a.id === id)?.keys ?? ""

function binds(): Bind[] {
    const list: Bind[] = ACTIONS.map((a) => ({
        keys: actionKeys(a.id),
        label: a.label,
        lua: `hl.dsp.exec_cmd(${luaStr(`ags request ${a.request}`)})`,
    }))
    for (const c of settings.commands.peek()) {
        list.push({ keys: c.keys, label: c.command, lua: `hl.dsp.exec_cmd(${luaStr(c.command)})` })
    }
    for (const ws of settings.bar.specialWorkspaces.peek()) {
        const label = ws.label || ws.name
        list.push({ keys: ws.key ?? "", label, lua: `hl.dsp.workspace.toggle_special(${luaStr(ws.name)})` })
        list.push({
            keys: ws.moveKey ?? "",
            label: `Move window to ${label}`,
            lua: `hl.dsp.window.move({ workspace = ${luaStr(`special:${ws.name}`)} })`,
        })
    }
    for (const [id, look] of Object.entries(settings.workspaces.peek())) {
        if (!/^\d+$/.test(id)) continue
        const label = look.label || `Workspace ${id}`
        list.push({ keys: look.key ?? "", label, lua: `hl.dsp.focus({ workspace = ${id} })` })
        list.push({
            keys: look.moveKey ?? "",
            label: `Move window to ${label}`,
            lua: `hl.dsp.window.move({ workspace = ${id} })`,
        })
    }
    return list.filter((b) => b.keys !== "" && parseKeys(b.keys) !== null)
}

/** What the shell itself uses a shortcut for, or null. */
export const shellUser = (keys: string) => binds().find((b) => canonical(b.keys) === canonical(keys))?.label ?? null

/** What a shortcut is already used for, or null if it's free. */
export async function shortcutUser(keys: string): Promise<string | null> {
    const mine = shellUser(keys)
    if (mine) return mine
    const wanted = canonical(keys)
    const all = await json<{ modmask: number; key: string; keycode: number; submap: string }[]>("binds")
    const taken = (all ?? []).some((b) => {
        const mods = MODS.filter((m) => b.modmask & MOD_BITS[m])
        return !b.submap && canonical([...mods, b.key || `code:${b.keycode}`].join(" + ")) === wanted
    })
    return taken ? "your Hyprland config" : null
}

/** Take a shortcut away from whatever uses it in Customize. */
export function releaseShortcut(keys: string) {
    const wanted = canonical(keys)
    const free = (k?: string) => (k && canonical(k) === wanted ? "" : k)
    const release = <T extends WorkspaceLook>(w: T): T => ({ ...w, key: free(w.key), moveKey: free(w.moveKey) })

    const actions = ACTIONS.filter((a) => canonical(actionKeys(a.id)) === wanted)
    if (actions.length) {
        settings.shortcuts.set({ ...settings.shortcuts.peek(), ...Object.fromEntries(actions.map((a) => [a.id, ""])) })
    }
    const { commands } = settings
    if (commands.peek().some((c) => c.keys && canonical(c.keys) === wanted)) {
        commands.set(commands.peek().map((c) => ({ ...c, keys: free(c.keys) ?? "" })))
    }
    const uses = (w: WorkspaceLook) => [w.key, w.moveKey].some((k) => k && canonical(k) === wanted)
    const specials = settings.bar.specialWorkspaces
    if (specials.peek().some(uses)) specials.set(specials.peek().map(release))
    const numbered = Object.entries(settings.workspaces.peek())
    if (numbered.some(([, w]) => uses(w))) {
        settings.workspaces.set(Object.fromEntries(numbered.map(([id, w]) => [id, release(w)])))
    }
}

const CAPTURE = "ags-capture"

/** Pauses all Hyprland shortcuts so the settings window can see the keys. */
export const pauseShortcuts = () =>
    evalLua(
        `if not ags_capture then ags_capture = true ` +
            `hl.define_submap("${CAPTURE}", function() hl.bind("CTRL + ALT + Escape", hl.dsp.submap("reset")) end) end ` +
            `hl.dispatch(hl.dsp.submap("${CAPTURE}"))`,
    )

export const resumeShortcuts = () =>
    evalLua(`if hl.get_current_submap() == "${CAPTURE}" then hl.dispatch(hl.dsp.submap("reset")) end`)

const line = (b: Bind) => `bind(${luaStr(b.keys)}, ${b.lua})`

/** key -> line that is active in Hyprland right now */
let active = new Map<string, string>()

function sync() {
    const next = new Map(binds().map((b) => [b.keys, line(b)]))
    const text = [
        "-- Generated by ags-shell. Change shortcuts in the Customize window instead of here.",
        "local function bind(keys, action)",
        "\tif ags_keys then",
        "\t\treturn ags_keys.own(keys, action)",
        "\tend",
        "\tpcall(hl.unbind, keys)",
        "\thl.bind(keys, action)",
        "end",
        "",
        ...next.values(),
        "",
    ].join("\n")
    if (text.trim() !== readText(FILE)) {
        ensureDir(`${HOME}/.config/hypr/ags`)
        writeText(FILE, text)
    }

    const lua: string[] = []
    for (const keys of active.keys()) if (!next.has(keys)) lua.push(`free(${luaStr(keys)})`)
    for (const [keys, l] of next) {
        if (active.get(keys) !== l) lua.push(l)
    }
    active = next
    if (!lua.length) return
    // Without before.lua, whatever hyprland.lua had on these keys is gone until the config is reloaded.
    evalLua(
        `local free = ags_keys and ags_keys.free or function(k) pcall(hl.unbind, k) end ` +
            `local bind = ags_keys and ags_keys.own or function(k, a) pcall(hl.unbind, k) hl.bind(k, a) end ` +
            lua.join(" "),
    )
}

export function initShortcuts() {
    resumeShortcuts() // in case the shell was stopped while recording one
    for (const l of (readText(FILE) ?? "").split("\n")) {
        const keys = l.match(/^bind\("([^"]+)"/)?.[1]
        if (keys) active.set(keys, l)
    }
    sync()
    const queue = debounce(150, sync)
    settings.shortcuts.get.subscribe(queue)
    settings.workspaces.get.subscribe(queue)
    settings.commands.get.subscribe(queue)
    settings.bar.specialWorkspaces.get.subscribe(queue)
}
