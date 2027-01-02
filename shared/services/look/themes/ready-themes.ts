// Ready-made themes. Each has a folder in assets/themes, laid out like the ones of your own themes, see theme-folders.ts:
//
//   theme.json        its name, its order in the list, and the colors and wallpaper for dark and light. `look` can have values of other options
//   style.css         only for those with more than colors
//   pictures/         the wallpapers, and what the style uses
//   attribution.txt   who made the pictures
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { line, mapOf, matching, number, shape } from "../../../lib/check"
import { ColorOverrides, ColorRole, hexToHsl, invertOverrides } from "../../../lib/color"
import { parseJson } from "../../../lib/files/own-file"
import { readyFolders, readyStyle, READY_THEME_FOLDER } from "../../../lib/pictures/pictures"
import { exists, readText } from "../../../lib/util"
import { overrides } from "../../../settings/schema"
import { Look } from "../../../settings/types"
import { fileSum, isThemeFile, Original, STYLE, Version } from "./theme-folders"

type Mode = "dark" | "light"
type ThemeVersion = { colors: ColorOverrides; wallpaper: string }
/** `look` is what it says about other options. `folder` is its name in assets/themes, and `style` the same when it has a style.css, or else "". */
export type ReadyTheme = { name: string; folder: string; style: string; look: Look } & Record<Mode, ThemeVersion>

const version = shape<ThemeVersion>({ colors: overrides, wallpaper: matching(/^pictures\/[^/]+$/) }, ["colors", "wallpaper"])
const checkData = shape<{ name: string; order: number; look?: Look; versions: Record<Mode, ThemeVersion> }>(
    { name: line, order: number, look: mapOf(line, (v) => v), versions: shape<Record<Mode, ThemeVersion>>({ dark: version, light: version }, ["dark", "light"]) },
    ["name", "order", "versions"],
)

function read(folder: string) {
    const path = `${READY_THEME_FOLDER}/${folder}`
    const data = checkData(parseJson(readText(`${path}/theme.json`)))
    if (!data) {
        console.error(`${path}/theme.json is missing or has a mistake`)
        return []
    }
    const at = (v: ThemeVersion) => ({ ...v, wallpaper: `${path}/${v.wallpaper}` })
    const { dark, light } = data.versions
    return [{ order: data.order, theme: { name: data.name, folder, style: readyStyle(folder) ?? "", look: data.look ?? {}, dark: at(dark), light: at(light) } }]
}

export const READY_THEMES: ReadyTheme[] = readyFolders()
    .flatMap(read)
    .sort((a, b) => a.order - b.order)
    .map((t) => t.theme)

/** What it changes in one mode */
export const readyLook = ({ style, look }: ReadyTheme, { colors, wallpaper }: ThemeVersion): Look => ({
    "theme.style": style,
    // Pictures and colors for single parts would hide those of the theme.
    ...(style ? { "theme.pictures": {}, "theme.decor": {}, "theme.swapped": {} } : {}),
    ...look,
    "theme.source": "color",
    "theme.seed": colors.primary,
    "theme.scheme": "scheme-tonal-spot",
    "theme.overrides": colors,
    "wallpaper.current": wallpaper,
})

/** Named like in its style, such as "pictures/leaf.png" */
export function picturesOf({ folder }: ReadyTheme): string[] {
    const all = Gio.File.new_for_path(`${READY_THEME_FOLDER}/${folder}/pictures`).enumerate_children("standard::name", Gio.FileQueryInfoFlags.NONE, null)
    return Array.from(all, (info) => `pictures/${info.get_name()}`).sort()
}

export const READY_WALLPAPERS = READY_THEMES.flatMap((t) => [t.dark.wallpaper, t.light.wallpaper])

const sameColors = (a: ColorOverrides, b: ColorOverrides) =>
    Object.keys({ ...a, ...b }).every((k) => a[k as ColorRole] === b[k as ColorRole])

/** The ready-made theme these colors belong to, in either mode. */
export const readyTheme = (colors: ColorOverrides) =>
    READY_THEMES.find((t) => sameColors(t.dark.colors, colors) || sameColors(t.light.colors, colors))

/** Hand-picked colors as they are used in a mode. Colors made for the other one are swapped or adapted. */
export function colorsFor(colors: ColorOverrides, mode: Mode): ColorOverrides {
    if (!colors.surface) return colors
    const made: Mode = hexToHsl(colors.surface).l < 0.5 ? "dark" : "light"
    if (made === mode) return colors
    return readyTheme(colors)?.[mode].colors ?? invertOverrides(colors, mode === "dark")
}

/** The style and the pictures of a ready-made theme, by their name in it */
export function readyFiles(ready: ReadyTheme) {
    const from = `${READY_THEME_FOLDER}/${ready.folder}`
    return new Map([STYLE, ...picturesOf(ready)].filter((name) => isThemeFile(name) && exists(`${from}/${name}`)).map((name) => [name, `${from}/${name}`]))
}

/** What a ready-made theme says, like a folder would say it */
export function readyData(ready: ReadyTheme) {
    const named = (v: Version): Version => ({ ...v, wallpaper: `pictures/${GLib.path_get_basename(v.wallpaper)}` })
    const versions = { dark: named(ready.dark), light: named(ready.light) }
    const { "theme.style": _, ...look } = readyLook(ready, versions.dark)
    return { look, versions }
}

export const sumOfText = (text: string) => GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, text.trim(), -1)!

export const readyOriginal = (ready: ReadyTheme): Original => ({
    from: ready.folder,
    ...readyData(ready),
    files: Object.fromEntries([...readyFiles(ready)].map(([name, path]) => [name, name.endsWith(".css") ? sumOfText(readText(path) ?? "") : fileSum(path)])),
})
