// Every external program the shell relies on, so it can be swapped in Customize > Tools.
// Commands are bash snippets. {name} placeholders are filled in (and quoted) by command().
import { settings } from "./settings"
import { isWebLink, sh, shellQuote, which } from "./util"

export interface Choice {
    id: string
    label: string
    /** programs that have to be installed */
    bins: string[]
    run: string
}

interface Tool {
    label: string
    hint?: string
    /** placeholders available to a custom command */
    vars: string[]
    choices: Choice[]
    /** the shell reads this program's output, so any other command wouldn't work */
    fixed?: boolean
}

const choice = (id: string, run: string, label = id, bins = [id]): Choice => ({ id, label, bins, run })

const wallpaperDaemon = (bin: string) =>
    `pgrep -x ${bin}-daemon >/dev/null || setsid -f ${bin}-daemon >/dev/null 2>&1; ` +
    `for i in $(seq 30); do ${bin} query >/dev/null 2>&1 && break; sleep 0.1; done; ` +
    `${bin} img {file} --transition-type {transition} --transition-duration 1.2 --transition-fps 60 --transition-pos top-right`

export const TOOLS = {
    terminal: {
        label: "Terminal",
        hint: "Opens commands from the launcher",
        vars: ["cmd"],
        choices: [
            choice("kitty", "kitty -e bash -c {cmd}"),
            choice("foot", "foot bash -c {cmd}"),
            choice("alacritty", "alacritty -e bash -c {cmd}"),
            choice("ghostty", "ghostty -e bash -c {cmd}"),
            choice("wezterm", "wezterm start -- bash -c {cmd}"),
            choice("konsole", "konsole -e bash -c {cmd}"),
            choice("gnome-terminal", "gnome-terminal -- bash -c {cmd}"),
            choice("xterm", "xterm -e bash -c {cmd}"),
        ],
    },
    files: {
        label: "File manager",
        vars: ["path"],
        choices: [
            choice("xdg-open", "xdg-open {path}", "System default"),
            choice("thunar", "thunar {path}"),
            choice("nautilus", "nautilus {path}"),
            choice("dolphin", "dolphin {path}"),
            choice("nemo", "nemo {path}"),
        ],
    },
    links: {
        label: "Links",
        hint: "Opens web pages",
        vars: ["url"],
        choices: [
            choice("xdg-open", "xdg-open {url}", "System default"),
            choice("firefox", "firefox {url}"),
            choice("chromium", "chromium {url}"),
            choice("brave", "brave {url}"),
        ],
    },
    wallpaper: {
        label: "Wallpaper",
        vars: ["file", "transition"],
        choices: [
            choice("awww", wallpaperDaemon("awww"), "awww", ["awww", "awww-daemon"]),
            choice("swww", wallpaperDaemon("swww"), "swww", ["swww", "swww-daemon"]),
            choice(
                "hyprpaper",
                "pgrep -x hyprpaper >/dev/null || { setsid -f hyprpaper >/dev/null 2>&1; sleep 1; }; " +
                    // Version 0.8 replaced "reload" with "wallpaper".
                    "hyprctl hyprpaper reload ,{file} | grep -qx ok || hyprctl hyprpaper wallpaper ,{file},cover",
            ),
            choice("swaybg", "pkill -x swaybg; setsid -f swaybg -m fill -i {file} >/dev/null 2>&1"),
        ],
    },
    palette: {
        label: "Colors from wallpaper",
        hint: "Built-in is simpler, but needs nothing installed",
        fixed: true,
        vars: [],
        choices: [choice("matugen", "matugen"), choice("builtin", "builtin", "Built-in", [])],
    },
    screenshot: {
        label: "Screenshot",
        vars: ["mode", "file"],
        choices: [
            choice(
                "grim",
                `if [ {mode} = region ]; then area=$(slurp -d) && grim -g "$area" {file}; else grim {file}; fi`,
                "grim + slurp",
                ["grim", "slurp"],
            ),
            choice("hyprshot", "if [ {mode} = region ]; then hyprshot -s -m region -r; else hyprshot -s -m output -m active -r; fi > {file}"),
            choice("grimblast", "if [ {mode} = region ]; then grimblast save area {file}; else grimblast save output {file}; fi"),
        ],
    },
    editor: {
        label: "After a screenshot",
        vars: ["file", "output"],
        choices: [
            choice("satty", "satty --filename {file} --output-filename {output} --copy-command wl-copy", "satty"),
            choice("swappy", "swappy -f {file} -o {output}", "swappy"),
            choice("save", "cp {file} {output}; wl-copy < {file}", "Save and copy", ["wl-copy"]),
        ],
    },
    picker: {
        label: "Color picker",
        hint: "Your own command has to print a hex color",
        vars: [],
        choices: [
            choice("hyprpicker", "hyprpicker -f hex"),
            choice(
                "grim",
                `grim -g "$(slurp -p)" -t ppm - | tail -c 3 | od -An -tu1 | awk '{ printf "#%02x%02x%02x", $1, $2, $3 }'`,
                "grim + slurp",
                ["grim", "slurp"],
            ),
        ],
    },
    nightlight: {
        label: "Night light",
        hint: "Your own command has to keep running while it's on",
        vars: ["temp"],
        choices: [
            choice("hyprsunset", "exec hyprsunset -t {temp}"),
            choice("wlsunset", "exec wlsunset -t {temp} -T $(({temp} + 1))"),
            choice("gammastep", "exec gammastep -m wayland -O {temp}"),
        ],
    },
    brightness: {
        label: "Brightness",
        vars: ["percent", "device"],
        choices: [
            choice("brightnessctl", "brightnessctl -q -d {device} set {percent}%"),
            choice("light", "light -S {percent}"),
        ],
    },
    waves: {
        label: "Music waves",
        hint: "Listens to what is playing, only while the player is open",
        fixed: true,
        vars: ["rate"],
        choices: [
            choice(
                "pw-record",
                "exec pw-record -P '{ stream.capture.sink=true }' --rate {rate} --channels 1 --format s16 --latency 20ms -",
                "PipeWire",
                ["pw-record"],
            ),
            choice("parec", "exec parec -d @DEFAULT_MONITOR@ --rate={rate} --channels=1 --format=s16le --latency-msec=20", "PulseAudio", ["parec"]),
        ],
    },
    calculator: {
        label: "Calculator",
        vars: ["expr"],
        choices: [choice("qalc", "qalc -t {expr}"), choice("bc", "echo {expr} | bc -l")],
    },
    gpu: {
        label: "GPU switching",
        fixed: true,
        vars: ["mode"],
        choices: [
            choice("envycontrol", "pkexec envycontrol -s {mode}"),
            choice(
                "supergfxctl",
                "case {mode} in integrated) supergfxctl -m Integrated;; hybrid) supergfxctl -m Hybrid;; nvidia) supergfxctl -m AsusMuxDgpu;; esac",
            ),
        ],
    },
    power: {
        label: "Sleep, restart, shut down",
        vars: ["action"],
        choices: [choice("systemctl", "systemctl {action}"), choice("loginctl", "loginctl {action}")],
    },
    idle: {
        label: "Idle detection",
        hint: "For the times on the Power page",
        fixed: true,
        vars: [],
        choices: [choice("hypridle", "hypridle"), choice("swayidle", "swayidle")],
    },
    logout: {
        label: "Log out",
        vars: [],
        choices: [
            choice("hyprshutdown", "hyprshutdown"),
            choice("uwsm", "uwsm stop"),
            choice("hyprland", "hyprctl dispatch 'hl.dsp.exit()'", "Exit Hyprland", ["hyprctl"]),
        ],
    },
} satisfies Record<string, Tool>

export type ToolId = keyof typeof TOOLS
export const TOOL_IDS = Object.keys(TOOLS) as ToolId[]
export const toolInfo = (id: ToolId): Tool => TOOLS[id]

const installed = (c: Choice) => c.bins.every(which)

export const installedChoices = (id: ToolId) => toolInfo(id).choices.filter(installed)

/** The selected program, or the first installed one. Null when there is none. */
export function currentTool(id: ToolId): Choice | null {
    const selected = settings.tools.selected.peek()[id] ?? "auto"
    if (selected === "custom") {
        const run = settings.tools.custom.peek()[id]?.trim()
        if (run) return { id: "custom", label: "Custom", bins: [], run }
    }
    const usable = installedChoices(id)
    return usable.find((c) => c.id === selected) ?? usable[0] ?? null
}

const quote = (value: string) => (/^[\w./:@%+-]+$/.test(value) ? value : shellQuote(value))

export function command(id: ToolId, vars: Record<string, string | number> = {}): string | null {
    const tool = currentTool(id)
    if (!tool) {
        console.warn(`no program installed for "${toolInfo(id).label}", pick one in Customize > Tools`)
        return null
    }
    return tool.run.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? quote(String(vars[name])) : match))
}

/** Runs a tool and resolves to its output ("" when it fails or is missing). */
export async function runTool(id: ToolId, vars?: Record<string, string | number>): Promise<string> {
    const cmd = command(id, vars)
    return cmd ? sh(["bash", "-c", cmd]) : ""
}

/** Opens a link from a chat or a web page. */
export function openLink(url: string) {
    if (isWebLink(url)) runTool("links", { url })
    else console.warn(`not opened, only web links are: ${url.slice(0, 200)}`)
}
