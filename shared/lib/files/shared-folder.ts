// Files in ~/.config/ags-shell, by their name in there, such as "css/My clock.css".
//
// People copy that folder from others, so a link in it could point at any file of yours. The shell doesn't read or write
// through one until you allow it in Customize > System, which people do who keep their settings somewhere else.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { allow, allowed, IS_LOGIN } from "./allowed"
import { CONFIG_DIR, ensureDir, privateDir, readText, writeText } from "../util"

const MB = 1024 * 1024

const [found, setFound] = createState<Record<string, string>>({})
/** Links that wait for an answer, and where they lead. The folder itself is "". */
export { found as foundLinks }

const [linkAnswers, setLinkAnswers] = createState(0)
/** Changes when a link was allowed or removed, so that its file can be used */
export { linkAnswers }

function infoOf(path: string) {
    try {
        return Gio.File.new_for_path(path).query_info(
            "standard::type,standard::size,standard::symlink-target",
            Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,
            null,
        )
    } catch {
        return null
    }
}

const isLink = (path: string) => infoOf(path)?.get_file_type() === Gio.FileType.SYMBOLIC_LINK

/** Where a link ends up, also through other links. */
function targetOf(path: string): string {
    try {
        const [ok, out] = GLib.spawn_sync(null, ["realpath", "--", path], null, GLib.SpawnFlags.SEARCH_PATH, null)
        const target = new TextDecoder().decode(out ?? new Uint8Array()).replace(/\n$/, "")
        if (ok && target) return target
    } catch {
        // not installed
    }
    return ""
}

function report(name: string, target: string) {
    if (found.peek()[name] !== target) setFound({ ...found.peek(), [name]: target })
}

/** Where a file really is, null when a link leads there that isn't allowed. */
export function sharedPath(name: string): string | null {
    let path = CONFIG_DIR
    let at = ""
    for (const part of ["", ...name.split("/")]) {
        if (part === "." || part === "..") return null
        if (part) {
            path = `${path}/${part}`
            at = at ? `${at}/${part}` : part
        }
        if (!isLink(path)) continue
        const target = targetOf(path)
        // NixOS keeps settings there, where nobody can change them.
        if (!target || (allowed.peek().links?.[at] !== target && !target.startsWith("/nix/store/"))) {
            report(at, target)
            return null
        }
        path = target
    }
    return path
}

/** Null when there is none, or when it can't be used. */
export function readShared(name: string, maxSize = 5 * MB): string | null {
    const path = sharedPath(name)
    const info = path ? infoOf(path) : null
    // Reading or writing a pipe or a device would stop the shell.
    if (!path || info?.get_file_type() !== Gio.FileType.REGULAR) return null
    if (info.get_size() <= maxSize) return readText(path)
    console.warn(`${path} is too big, so it isn't used`)
    return null
}

export function writeShared(name: string, content: string): boolean {
    if (IS_LOGIN) return false
    const path = sharedPath(name)
    if (!path) return false
    const there = infoOf(path)
    if (there && there.get_file_type() !== Gio.FileType.REGULAR) return false
    if (!isLink(CONFIG_DIR)) privateDir(CONFIG_DIR)
    ensureDir(GLib.path_get_dirname(path))
    // Not a link anymore at this point, but it can still be a second name of another file.
    return writeText(path, content, false)
}

/** Names of the files in a folder, null when there is no such folder. */
export const sharedFiles = (folder: string) => namesIn(folder, (type) => type !== Gio.FileType.DIRECTORY)
/** The same for the folders in it. Links count too, because they may lead to one. */
export const sharedFolders = (folder: string) => namesIn(folder, (type) => type === Gio.FileType.DIRECTORY || type === Gio.FileType.SYMBOLIC_LINK)

function namesIn(folder: string, isWanted: (type: Gio.FileType) => boolean): string[] | null {
    const path = sharedPath(folder)
    if (!path) return null
    const files: string[] = []
    try {
        const all = Gio.File.new_for_path(path).enumerate_children("standard::name,standard::type", Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null)
        for (let info = all.next_file(null); info; info = all.next_file(null)) {
            if (isWanted(info.get_file_type())) files.push(info.get_name())
        }
    } catch {
        return null
    }
    return files.sort()
}

function answered(name: string) {
    const { [name]: _, ...rest } = found.peek()
    setFound(rest)
    setLinkAnswers(linkAnswers.peek() + 1)
}

export function allowLink(name: string) {
    allow({ links: { ...allowed.peek().links, [name]: found.peek()[name] } })
    answered(name)
}

/** Only removes the link. The file that it points at stays. */
export function removeLink(name: string) {
    const parent = GLib.path_get_dirname(name)
    const folder = name ? sharedPath(parent === "." ? "" : parent) : null
    if (name && !folder) return
    const path = name ? `${folder}/${GLib.path_get_basename(name)}` : CONFIG_DIR
    if (isLink(path)) GLib.unlink(path)
    answered(name)
}

/** For showing it to the user */
export const sharedName = (name: string) => GLib.path_get_basename(CONFIG_DIR) + (name && `/${name}`)
