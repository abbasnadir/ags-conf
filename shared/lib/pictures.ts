// Finds the pictures that settings point at, also on another PC. The copies in ~/.config/ags-shell/pictures are made by
// shared/services/look/pictures.ts.
import GLib from "gi://GLib"
import { Check, matching, path } from "./check"
import { KEPT_ENDING } from "./clean-picture"
import { sharedPath } from "./shared-folder"
import { exists, expandHome, HOME } from "./util"

/** Wallpapers that belong to the ready-made themes */
export const THEME_WALLPAPERS = `${SRC}/assets/wallpapers`

/** Folders with the style and the pictures of those that are more than colors */
export const THEME_STYLES = ["forest", "panda"] as const
export const themeStyle = (name: string) => `${SRC}/assets/themes/${name}/style.css`

/** In ~/.config/ags-shell */
export const PICTURE_FOLDER = "pictures"
/** Every theme that you saved or added has a folder in there, see shared/services/look/theme-folders.ts. */
export const THEME_FOLDER = "themes"
/** The name of a theme is the one of its folder. */
export const themeName = matching(/^[^/\p{C}\s.][^/\p{C}]{0,59}$/u)
/** What theme.style says for one of those */
export const folderStyle: Check<string> = (v) => (typeof v === "string" && v.startsWith(`${THEME_FOLDER}/`) && themeName(v.slice(THEME_FOLDER.length + 1)) ? v : undefined)

/** With "~", because the home folder has another name for everybody. */
export const shortPath = (file: string) => (file.startsWith(`${HOME}/`) ? `~${file.slice(HOME.length)}` : file)

/** What the copy of a picture is called. The end is different for pictures with the same name in other folders. */
export function copyName(file: string) {
    const [, name, ending] = GLib.path_get_basename(file).match(/^(.+?)(\.\w{1,5})?$/u)!
    const place = GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, shortPath(file), -1)!.slice(0, 8)
    return `${[...name].slice(0, 50).join("")}-${place}${KEPT_ENDING.test(ending ?? "") ? ending : ".png"}`
}

/** The picture, or when it isn't there: the same one of this shell, or its copy. */
export function findPicture(file: string): string {
    const full = expandHome(file)
    if (!full || exists(full)) return full
    const name = GLib.path_get_basename(full)
    const places = [sharedPath(`${PICTURE_FOLDER}/${copyName(full)}`), sharedPath(`${PICTURE_FOLDER}/${name}`)]
    // The shell can be in another folder there.
    if (full.endsWith(`/assets/wallpapers/${name}`)) places.unshift(`${THEME_WALLPAPERS}/${name}`)
    return places.find((p) => p && exists(p)) ?? full
}

export const picture: Check<string> = (v) => {
    const file = path(v)
    return file === undefined ? undefined : findPicture(file)
}
/** A personal one, which is never copied */
export const ownPicture: Check<string> = (v) => {
    const file = path(v)
    return file === undefined ? undefined : expandHome(file)
}
