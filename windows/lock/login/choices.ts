// Who can log in, and into what.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { isPicture } from "../../../shared/lib/image"
import { DATA_DIRS, readText, sh, which, writeText } from "../../../shared/lib/util"
import { systemFace } from "../user"

export type User = { id: string; name: string; face: string }
export type Desktop = { id: string; name: string; command: string[]; desktopNames: string }

/** Pictures that the shell copied, see shared/services/look/login-look.ts */
const FACES = `${GLib.get_user_config_dir()}/faces`

/** People, not the accounts of services */
export async function findUsers(): Promise<User[]> {
    const lines = (await sh(["getent", "passwd"])).split("\n").map((l) => l.split(":"))
    return lines
        .filter(([id, , uid, , , , shell]) => id && Number(uid) >= 1000 && Number(uid) < 60514 && !/(nologin|false)$/.test(shell ?? ""))
        .map(([id, , , , info]) => ({
            id,
            name: info?.split(",")[0] || id,
            face: [`${FACES}/${id}`, systemFace(id)].find(isPicture) ?? "",
        }))
}

function readDesktop(path: string): Desktop | null {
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
        const id = GLib.path_get_basename(path).replace(/\.desktop$/, "")
        return command?.length ? { id, name: get("Name") || id, command, desktopNames: get("DesktopNames").split(";").filter(Boolean).join(":") } : null
    } catch (e) {
        console.error(`${path}:`, e)
        return null
    }
}

/** Hyprland first, because that is where this shell runs. */
export function findDesktops(): Desktop[] {
    const found = new Map<string, Desktop>()
    for (const dir of [...DATA_DIRS, "/usr/local/share", "/usr/share"].map((d) => `${d}/wayland-sessions`)) {
        if (!GLib.file_test(dir, GLib.FileTest.IS_DIR)) continue
        const files = Gio.File.new_for_path(dir).enumerate_children("standard::name", Gio.FileQueryInfoFlags.NONE, null)
        for (let f = files.next_file(null); f; f = files.next_file(null)) {
            if (!f.get_name().endsWith(".desktop")) continue
            const desktop = readDesktop(`${dir}/${f.get_name()}`)
            if (desktop && !found.has(desktop.id)) found.set(desktop.id, desktop)
        }
    }
    const rank = (d: Desktop) => (d.id === "hyprland" ? 0 : d.desktopNames.includes("Hyprland") ? 1 : 2)
    return [...found.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
}

const LAST = `${GLib.get_home_dir()}/last.json`

/** The last user, and the last desktop of each user */
export type Last = { user?: string; desktops?: Record<string, string> }

export function readLast(): Last {
    try {
        return JSON.parse(readText(LAST) ?? "{}") ?? {}
    } catch {
        return {}
    }
}

export const saveLast = (last: Last) => writeText(LAST, JSON.stringify(last))
