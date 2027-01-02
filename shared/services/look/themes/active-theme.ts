// Which theme is in use, and what each theme says about the options: what comes with it, and above that what you saved in it.
// What you changed and didn't save, and switching to another one, is in theme-in-use.ts.
import { createComputed } from "gnim"
import { CHANGES_FOLDER } from "../../../lib/pictures/pictures"
import { settings } from "../../../settings/options"
import { groupOf } from "../../../settings/scopes"
import { checkedValue } from "../../../settings/store"
import { Look } from "../../../settings/types"
import { readyLook, READY_THEMES, ReadyTheme } from "./ready-themes"
import { FolderTheme, folderThemes, isAllowed, isHarmless, styleOf, themeChanges, ThemeData, themePicture, withPictures } from "./theme-folders"

export type Mode = "dark" | "light"

/**
 * The theme with the colors of whatever wallpaper you have. It has no folder, so nothing can be saved in it: a new wallpaper is in use
 * from then on, and everything else can only become a new theme.
 */
export const FROM_WALLPAPER = "From wallpaper"
const FROM_WALLPAPER_LOOK: Look = { "theme.style": "", "theme.source": "wallpaper", "theme.overrides": {} }

/** `id` is what theme.selected says for it. */
export type AnyTheme = {
    id: string
    name: string
    ready?: ReadyTheme
    own?: FolderTheme
    /** What you saved in a ready-made one */
    changes?: FolderTheme
    /** Where that is, or would be. The one from the wallpaper can't have any. */
    changesPlace?: string
    /** Nobody has picked a theme yet, so the settings decide everything. */
    isUnset?: boolean
}

export const COLORS = "theme.overrides"
export const WALLPAPER = "wallpaper.current"
const STYLE = "theme.style"

/** Themes that don't exist anymore are like the one from the wallpaper. Tracks changes of the files when it runs in a createComputed(). */
export function themeWithId(id: string): AnyTheme {
    const own = folderThemes().find((t) => t.place === id)
    if (own) return { id, name: own.name, own }
    const ready = READY_THEMES.find((t) => t.name === id)
    if (!ready) return { id: FROM_WALLPAPER, name: FROM_WALLPAPER, isUnset: id === "" }
    const changesPlace = `${CHANGES_FOLDER}/${ready.folder}`
    const changes = themeChanges().find((t) => t.place === changesPlace)
    return { id: ready.name, name: ready.name, ready, changes, changesPlace }
}

export const isFromWallpaper = ({ ready, own }: AnyTheme) => !ready && !own

/** The theme in use */
export const activeTheme = createComputed(() => themeWithId(settings.theme.selected()))
/** Its folder with everything that isn't ready-made */
export const folderOfActive = createComputed(() => activeTheme().own ?? activeTheme().changes)

/** Whether a style lies between the one of the shell and what was picked in Customize. Tracks changes like themeWithId(). */
export const hasStyle = createComputed(() => {
    const folder = folderOfActive()
    return settings.theme.style() !== "" || (!settings.theme.plain() && !!folder?.css.length && isAllowed(folder))
})

/** Whether it has other colors for dark than for light */
export const hasVersions = ({ ready, own }: AnyTheme) => !!(ready || own?.versions)

/** Without everything that its options wouldn't take */
export const checkedLook = (look: Look): Look =>
    Object.fromEntries(
        Object.entries(look).flatMap(([k, v]) => {
            const value = k === STYLE || groupOf(k) ? checkedValue(k, v) : undefined
            return value === undefined ? [] : [[k, value]]
        }),
    )

/** What is in a folder. Without its files, pictures stay as they are, and parts with a picture only have their color. */
function folderLook(theme: FolderTheme, mode: Mode, useFiles: boolean): Look {
    const isNone = (picture: string) => picture === "" || picture === "wallpaper"
    const found = (p: unknown) => (useFiles && themePicture(theme, p)) || ""
    const look = withPictures(theme.look, (p) => (isNone(p) ? p : found(p)))
    const version = theme.versions?.[mode]
    if (version) look[COLORS] = version.colors
    if (version?.wallpaper) look[WALLPAPER] = found(version.wallpaper)
    for (const key of [WALLPAPER, "lock.picture"]) if (!look[key] && theme.look[key] !== "") delete look[key]
    if (!look[WALLPAPER]) delete look[WALLPAPER]
    delete look[STYLE]
    return checkedLook(look)
}

/**
 * What a theme says in this mode, without what you didn't save. Nothing of somebody else's files is used before you allow them, or
 * without `useFiles`.
 */
export function themeLook({ ready, own, changes, isUnset }: AnyTheme, mode: Mode, useFiles = true): Look {
    if (own) return { ...folderLook(own, mode, useFiles && isAllowed(own)), [STYLE]: checkedValue(STYLE, styleOf(own)) ?? "" }
    const look = ready ? readyLook(ready, ready[mode]) : isUnset ? {} : FROM_WALLPAPER_LOOK
    return changes ? { ...look, ...folderLook(changes, mode, useFiles && isAllowed(changes)) } : look
}

/** Whether something in it waits for your OK */
export const waitsForOk = (theme: FolderTheme) => !isAllowed(theme) && !isHarmless(theme)

/** Dark and light of a ready-made theme as the folder with your changes has them. No wallpaper means the one of the theme. */
export const readyVersions = ({ dark, light }: ReadyTheme): NonNullable<ThemeData["versions"]> => ({
    dark: { colors: dark.colors, wallpaper: "" },
    light: { colors: light.colors, wallpaper: "" },
})
