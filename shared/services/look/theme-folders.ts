// Your themes. Each has a folder in ~/.config/ags-shell/themes with everything that it needs:
//
//   theme.json        colors and layout, the wallpapers for dark and light, and commands of bar items if you wanted them in there
//   style.css         the style that it is built on. What you pick in Customize wins over it
//   css/              custom CSS, which wins over that too, in the order of the names. Only your styles for all themes win over it
//   pictures/ fonts/  what the others use, by names such as "pictures/panda.jpg"
//   attribution.txt   who made the pictures
//
// People get such folders from others. So only the colors and the layout are used until you allow the rest, and only as it was
// then: the answer is kept with a checksum of all files.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { allow, allowed } from "../../lib/allowed"
import { Check, line, mapOf, matching, shape, text } from "../../lib/check"
import { ColorOverrides } from "../../lib/color"
import { cssUrl, exactState, isPicture } from "../../lib/image"
import { parseJson } from "../../lib/own-file"
import { THEME_FOLDER, themeName } from "../../lib/pictures"
import { linkAnswers, readShared, sharedFiles, sharedFolders, sharedPath } from "../../lib/shared-folder"
import { ensureDir } from "../../lib/util"
import { overrides } from "../../settings/schema"
import { Look, SurfaceLook } from "../../settings/types"

type Mode = "dark" | "light"
/** The wallpaper is "" in themes that were shared without files. */
export type Version = { colors: ColorOverrides; wallpaper: string }
export type ThemeData = {
    look: Look
    /** Only themes that were made for both modes have these. */
    versions?: Record<Mode, Version>
    /** By their place, such as "item:clock:middle" */
    commands?: Record<string, string>
}
/** `state` is another one after every change of its files. */
export type FolderTheme = ThemeData & { name: string; css: string[]; pictures: string[]; fonts: string[]; state: string }

const NAME = "[\\p{L}\\p{N}][\\p{L}\\p{N} ._-]{0,120}"
const KINDS = {
    css: new RegExp(`^${NAME}\\.css$`, "iu"),
    pictures: new RegExp(`^${NAME}\\.(png|jpe?g|webp|gif)$`, "iu"),
    fonts: new RegExp(`^${NAME}\\.(ttf|otf|ttc|otc|woff2?)$`, "iu"),
}
export const DATA = "theme.json"
export const STYLE = "style.css"
export const CREDITS = "attribution.txt"
/** Of each kind */
const MOST_FILES = 1000

/** Whether a theme can have a file with this name */
export function isThemeFile(file: string) {
    const [folder, name] = file.split("/")
    if (name === undefined) return [DATA, STYLE, CREDITS].includes(file)
    return file.split("/").length === 2 && Object.hasOwn(KINDS, folder) && KINDS[folder as keyof typeof KINDS].test(name)
}

const anything: Check<any> = (v) => v ?? undefined
const pictureName: Check<string> = (v) => (typeof v === "string" && v.startsWith("pictures/") && isThemeFile(v) ? v : undefined)
const maybePicture: Check<string> = (v) => (v === "" ? "" : pictureName(v))
const version = shape<Version>({ colors: overrides, wallpaper: maybePicture }, ["colors", "wallpaper"])
/** Its look is checked by the options when the theme is used, see saved-themes.ts. */
const checkData = shape<ThemeData>(
    {
        look: mapOf(line, anything),
        versions: shape<Record<Mode, Version>>({ dark: version, light: version }, ["dark", "light"]),
        commands: mapOf(matching(/^item:\w{1,40}:(middle|right)$/), text, 100),
    },
    ["look"],
)
export const readData = (json: string | null) => checkData(parseJson(json))

const at = (theme: string, file: string) => `${THEME_FOLDER}/${theme}/${file}`
/** Null when it isn't there, or behind a link that isn't allowed. */
function pathOf(theme: string, file: string): string | null {
    const path = sharedPath(at(theme, file))
    return path && GLib.file_test(path, GLib.FileTest.IS_REGULAR) ? path : null
}

function read(name: string): FolderTheme | null {
    if (themeName(name) === undefined) return null
    const data = readData(readShared(at(name, DATA)))
    if (!data) return null
    const named = (kind: string) => (sharedFiles(at(name, kind)) ?? []).filter((f) => KINDS[kind as keyof typeof KINDS].test(f))
    // Leaving some out would hide them from you.
    if (Object.keys(KINDS).some((kind) => named(kind).length > MOST_FILES)) {
        console.warn(`The theme “${name}” has too many files, so it isn't used`)
        return null
    }
    const files = (kind: keyof typeof KINDS) => named(kind).filter((f) => pathOf(name, `${kind}/${f}`))
    const sorted = files("css").sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    const css = [...(pathOf(name, STYLE) ? [STYLE] : []), ...sorted.map((f) => `css/${f}`)]
    const theme = { ...data, name, css, pictures: files("pictures").map((f) => `pictures/${f}`), fonts: files("fonts").map((f) => `fonts/${f}`), state: "" }
    return { ...theme, state: stateOf(theme) }
}

const filesOf = (theme: FolderTheme) => [DATA, ...theme.css, ...theme.pictures, ...theme.fonts].map((file) => ({ file, path: pathOf(theme.name, file) }))
const stateOf = (theme: FolderTheme) =>
    filesOf(theme)
        .map(({ file, path }) => `${file} ${path && exactState(path)}`)
        .join("\n")

/** What a style is called: without its number, which only keeps the order */
export const cssLabel = (file: string) => GLib.path_get_basename(file).replace(/\.css$/i, "").replace(/^\d+ (?=.)/, "")
export const cssFile = (number: number, label: string) =>
    `css/${String(number).padStart(2, "0")} ${label.replace(/[^\p{L}\p{N} ._-]/gu, "-").slice(0, 60).trim() || "Style"}.css`

const [folderThemes, setFolderThemes] = createState<FolderTheme[]>([], { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) })
/** Sorted by name */
export { folderThemes }

/** Something else after every change of its pictures, also when they keep their names */
export const pictureStates = (theme: FolderTheme) =>
    theme.state
        .split("\n")
        .filter((line) => line.startsWith("pictures/"))
        .join("\n")

export const themeCalled = (name: string) => folderThemes.peek().find((t) => t.name === name)
/** The theme that theme.style stands for, undefined for the ready-made ones. */
export const themeOfStyle = (style: string) => (style.startsWith(`${THEME_FOLDER}/`) ? themeCalled(style.slice(THEME_FOLDER.length + 1)) : undefined)
export const styleOf = (theme: FolderTheme) => (theme.css.length ? `${THEME_FOLDER}/${theme.name}` : "")

/** Also finds what was put there by hand. */
export function refreshThemes() {
    const names = (sharedFolders(THEME_FOLDER) ?? []).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    setFolderThemes(names.flatMap((name) => read(name) ?? []))
    watch()
}

let onChange = () => {}
const monitors = new Map<string, Gio.FileMonitor>()

/** The folder with all themes, and those in it */
function watch() {
    const inside = folderThemes.peek().flatMap((t) => ["", ...Object.keys(KINDS)].map((kind) => at(t.name, kind)))
    const paths = new Set([THEME_FOLDER, ...inside].flatMap((folder) => sharedPath(folder) ?? []).filter((p) => GLib.file_test(p, GLib.FileTest.IS_DIR)))
    for (const [path, monitor] of monitors) {
        if (paths.has(path) && !monitor.is_cancelled()) continue
        monitor.cancel()
        monitors.delete(path)
    }
    for (const path of paths) {
        if (monitors.has(path)) continue
        const monitor = Gio.File.new_for_path(path).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null)
        monitor.connect("changed", () => onChange())
        monitors.set(path, monitor)
    }
}

// ---------------------------------------------------------------- what you allowed

/** By path, for as long as the file is the same */
const sums = new Map<string, { state: string; sum: string }>()

export function fileSum(path: string) {
    const state = exactState(path)
    const known = sums.get(path)
    if (known?.state === state) return known.sum
    const sum = GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA256, GLib.MappedFile.new(path, false).get_bytes())!
    sums.set(path, { state, sum })
    return sum
}

/** Of all its files with their names */
const sumOf = (theme: FolderTheme) =>
    GLib.compute_checksum_for_string(
        GLib.ChecksumType.SHA256,
        filesOf(theme)
            .map(({ file, path }) => `${file} ${path ? fileSum(path) : ""}`)
            .join("\n"),
        -1,
    )!

/** Whether you allowed everything in it, as it is now */
export const isAllowed = (theme: FolderTheme) => allowed.peek().themes?.[theme.name]?.sum === sumOf(theme)
export const hasAllowedCommands = (theme: FolderTheme) => isAllowed(theme) && !!allowed.peek().themes![theme.name].commands
/** With only colors and a layout, there is nothing to allow. */
export const isHarmless = (theme: FolderTheme) => ![theme.css, theme.pictures, theme.fonts, Object.keys(theme.commands ?? {})].some((l) => l.length)

export const allowTheme = (theme: FolderTheme, commands: boolean) =>
    allow({ themes: { ...allowed.peek().themes, [theme.name]: { sum: sumOf(theme), commands } } })

export function forgetTheme(name: string) {
    const { [name]: _, ...rest } = allowed.peek().themes ?? {}
    allow({ themes: rest })
}

/** Whether its files are still those that were shown. They can change while a question is open. */
export function isSameTheme(shown: FolderTheme) {
    refreshThemes()
    return themeCalled(shown.name)?.state === shown.state
}

/** Whether you can change its files here. Before that, somebody else's have to be allowed. */
export const canEdit = (theme: FolderTheme) => isAllowed(theme) || isHarmless(theme)

/**
 * Changes files of a theme. It stays allowed, because the change is yours. What another program changed in the meantime isn't,
 * so then nothing happens. Returns the theme with its new files.
 */
export function changeTheme(name: string, change: (folder: string) => void) {
    const [before, folder] = [read(name), sharedPath(`${THEME_FOLDER}/${name}`)]
    if (!before || !folder || !canEdit(before)) return null
    // A link in there could lead the change to other files of yours.
    if ([DATA, STYLE, CREDITS, ...Object.keys(KINDS)].some((file) => sharedPath(at(name, file)) === null)) return null
    const commands = hasAllowedCommands(before)
    try {
        change(folder)
    } finally {
        const now = read(name)
        if (now) allowTheme(now, commands)
        refreshThemes()
    }
    return themeCalled(name) ?? null
}

// ---------------------------------------------------------------- its files

/** What the files of pictures start with. Drawings aren't there, because they can name other files. */
export const PICTURES = /^(\x89PNG\r\n\x1a\n|\xff\xd8\xff|GIF8[79]a|RIFF[^]{4}WEBP)/
export const startOf = (bytes: Uint8Array) => String.fromCharCode(...bytes.subarray(0, 12))

export function themePicture(theme: FolderTheme, file: unknown): string | null {
    const path = typeof file === "string" && theme.pictures.includes(file) ? pathOf(theme.name, file) : null
    if (!path || !isPicture(path)) return null
    const stream = Gio.File.new_for_path(path).read(null)
    const start = startOf(stream.read_bytes(12, null).toArray())
    stream.close(null)
    return PICTURES.test(start) ? path : null
}
/** Where a file of it is, null when there is none */
export const themeFile = (theme: FolderTheme, file: string) => pathOf(theme.name, file)
export const themeCss = (theme: FolderTheme, file: string) => readShared(at(theme.name, file)) ?? ""

/** For safeCss(): styles name pictures as seen from their own place. Anything else is refused. */
export function loaderOf(theme: FolderTheme, file: string) {
    const addresses: string[] = []
    const load = (address: string) => {
        const from = file.includes("/") ? "../" : ""
        let name = ""
        try {
            name = decodeURI(address)
        } catch {
            return null
        }
        const path = name.startsWith(from) ? themePicture(theme, name.slice(from.length)) : null
        if (!path) return null
        addresses.push(GLib.filename_to_uri(path, null))
        return cssUrl(path)
    }
    return { load, addresses }
}

/** Changes the pictures in a look, which are paths, "pictures/…" in themes, "wallpaper" or "" for none. */
export function withPictures(look: Look, change: (picture: string) => string): Look {
    const result = { ...look }
    for (const key of ["wallpaper.current", "lock.picture"]) if (typeof look[key] === "string") result[key] = change(look[key] as string)
    const surfaces = look["theme.pictures"]
    if (surfaces && typeof surfaces === "object") {
        result["theme.pictures"] = Object.fromEntries(
            Object.entries(surfaces as Record<string, SurfaceLook>).map(([id, s]) => [id, s && typeof s.image === "string" ? { ...s, image: change(s.image) } : s]),
        )
    }
    return result
}

export function initThemeFolders(changed: () => void) {
    onChange = changed
    // Otherwise there is nothing to watch.
    const path = sharedPath(THEME_FOLDER)
    if (path) ensureDir(path)
    refreshThemes()
    linkAnswers.subscribe(refreshThemes)
}
