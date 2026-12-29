// The desktops that are installed.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { which } from "../../shared/lib/util"

export type Desktop = { id: string; name: string; command: string[]; desktopNames: string; type: "wayland" | "x11" }

const FOLDERS = { wayland: "wayland-sessions", x11: "xsessions" }
/** Wayland desktops start by themselves, the others need an X server first. */
const START_X = ["startx", "/usr/bin/env"]

function readDesktop(path: string, type: Desktop["type"]): Desktop | null {
    const file = new GLib.KeyFile()
    const get = (key: string) => {
        try {
            return file.get_locale_string("Desktop Entry", key, null) ?? ""
        } catch {
            return ""
        }
    }
    try {
        file.load_from_file(path, GLib.KeyFileFlags.NONE)
        if (get("Hidden") === "true" || get("NoDisplay") === "true") return null
        const needs = get("TryExec")
        if (needs && !which(needs)) return null
        const [, command] = GLib.shell_parse_argv(get("Exec").replace(/%[a-zA-Z]/g, "").trim())
        if (!command?.length) return null
        const base = GLib.path_get_basename(path).replace(/\.desktop$/, "")
        const name = get("Name") || base
        const desktopNames = get("DesktopNames").split(";").filter(Boolean).join(":") || base
        if (type === "wayland") return { id: base, name, command, desktopNames, type }
        // Some desktops have both, under the same name.
        return { id: `x11:${base}`, name: /x11|xorg/i.test(name) ? name : `${name} (X11)`, command: [...START_X, ...command], desktopNames, type }
    } catch (e) {
        console.error(`${path}:`, e)
        return null
    }
}

/** Hyprland first, because that is where this shell runs. */
export function findDesktops(): Desktop[] {
    const found = new Map<string, Desktop>()
    const types = (["wayland", "x11"] as const).filter((type) => type === "wayland" || which(START_X[0]))
    // Only those of the system. The login screen starts them for everybody, so one user may not add any.
    const dirs = [...GLib.get_system_data_dirs(), "/usr/local/share", "/usr/share"]
    for (const { dir, type } of types.flatMap((type) => dirs.map((d) => ({ dir: `${d}/${FOLDERS[type]}`, type })))) {
        if (!GLib.file_test(dir, GLib.FileTest.IS_DIR)) continue
        const files = Gio.File.new_for_path(dir).enumerate_children("standard::name", Gio.FileQueryInfoFlags.NONE, null)
        for (let f = files.next_file(null); f; f = files.next_file(null)) {
            if (!f.get_name().endsWith(".desktop")) continue
            const desktop = readDesktop(`${dir}/${f.get_name()}`, type)
            if (desktop && !found.has(desktop.id)) found.set(desktop.id, desktop)
        }
    }
    const rank = (d: Desktop) => (d.id === "hyprland" ? 0 : d.desktopNames.includes("Hyprland") ? 1 : 2)
    return [...found.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
}
