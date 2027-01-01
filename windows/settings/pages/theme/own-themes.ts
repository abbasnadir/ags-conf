// Using, sharing, adding, copying and deleting themes. What a theme brings besides colors has to be allowed first.
import { Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import { createState } from "gnim"
import { readyLook, ReadyTheme } from "../../../../shared/services/look/ready-themes"
import { applyLook, applyTheme, folderLook, selectedName, themeInUse } from "../../../../shared/services/look/saved-themes"
import { addStyle, addThemeStyle, StyleId, styleName, themeOf } from "../../../../shared/services/look/custom-css"
import {
    addFile,
    copyStyle,
    copyTheme,
    deleteTheme,
    ENDING,
    exportTheme,
    importTheme,
    removeFile,
    saveTheme,
    ThemeError,
    updateTheme,
} from "../../../../shared/services/look/theme-files"
import {
    allowTheme,
    canEdit,
    FolderTheme,
    folderThemes,
    hasAllowedCommands,
    isAllowed,
    isHarmless,
    isSameTheme,
    styleOf,
    themeCalled,
} from "../../../../shared/services/look/theme-folders"
import { settings } from "../../../../shared/settings/options"
import { options } from "../../../../shared/settings/store"
import { localPath } from "../../../../shared/lib/image"
import { expandHome } from "../../../../shared/lib/util"
import { closePopup, openPopup, popupOpen } from "../../../../shared/services/popups"
import { tell } from "../../feedback"
import { currentPlace, goTo } from "../../nav"
import { offer } from "../../Offer"

const [question, setQuestion] = createState<FolderTheme | null>(null)
/** The theme whose files and commands wait for an answer. Its colors are in use already. */
export { question as themeQuestion }

function failed(e: unknown, text: string) {
    if (!(e instanceof ThemeError)) console.error(`${text}:`, e)
    tell(e instanceof ThemeError ? e.message : text, true)
}

function apply(theme: FolderTheme, use: { files: boolean; commands: boolean }, isRest = false) {
    const wasOff = !settings.css.enabled.peek()
    applyTheme(theme, use, isRest)
    if (wasOff && settings.css.enabled.peek()) tell("Custom CSS is on again, because this theme has styles")
}

export function useReadyTheme(theme: ReadyTheme) {
    const look = readyLook(theme, theme[settings.theme.mode.peek()])
    const { "wallpaper.current": _, ...rest } = look
    applyLook(theme.name, settings.theme.withWallpaper.peek() ? look : rest, theme.name)
}

export function useTheme(shown: FolderTheme) {
    // It may have changed since it was put on the screen.
    const theme = themeCalled(shown.name) ?? shown
    if (isAllowed(theme)) return apply(theme, { files: true, commands: hasAllowedCommands(theme) })
    apply(theme, { files: false, commands: false })
    if (!isHarmless(theme)) setQuestion(theme)
}

export function allowAll(commands: boolean) {
    const theme = question.peek()
    setQuestion(null)
    if (!theme) return
    if (!isSameTheme(theme)) {
        const now = themeCalled(theme.name)
        if (now && !isHarmless(now)) setQuestion(now)
        return tell(`The files of “${theme.name}” have just changed. Check them again`, true)
    }
    allowTheme(theme, commands)
    apply(theme, { files: true, commands }, true)
}

/** False when there was no question. */
export function refuseTheme() {
    const wasAsked = question.peek() !== null
    setQuestion(null)
    return wasAsked
}

/**
 * For a theme that is a copy of what is on the screen. From now on its own files are used, so that you see changes in them, and
 * that dark and light know their wallpapers. `hasPictures` = also the pictures on the screen are those of the theme
 */
function becomes(theme: FolderTheme, hasPictures = true) {
    settings.theme.selected.set(selectedName(theme))
    if (settings.css.enabled.peek()) settings.theme.style.set(styleOf(theme))
    if (!hasPictures) return
    const look = folderLook(theme, true)
    for (const key of ["wallpaper.current", "lock.picture", "theme.pictures"]) if (look[key] || (look[key] === "" && key !== "wallpaper.current")) options.get(key)?.set(look[key])
}

export async function saveCurrent(name: string, withCommands: boolean, withYours: boolean) {
    try {
        const { theme, problems } = await saveTheme(name, withCommands, withYours)
        becomes(theme)
        tellSaved(theme, problems, "is one of your themes now")
        return theme
    } catch (e) {
        failed(e, "Your theme can't be saved")
        return null
    }
}

function tellSaved({ name }: FolderTheme, problems: string[], done: string) {
    if (!problems.length) return tell(`“${name}” ${done}`)
    const more = problems.length > 1 ? ` There are ${problems.length - 1} more like this.` : ""
    console.warn(`theme ${name}:\n${problems.join("\n")}`)
    tell(`“${name}” ${done}, but not everything can be in a theme. ${problems[0]}.${more}`, true)
}

export const offerUpdate = (theme: FolderTheme) =>
    offer(`Update “${theme.name}”?`, [
        {
            icon: "sync",
            title: "Put the current look into this theme",
            hint: "This replaces its colors, bars, lock screen and wallpaper. Its CSS and the pictures that you added stay.",
            onChoose: () => void update(theme.name),
        },
    ])

async function update(name: string) {
    try {
        const { theme, problems } = await updateTheme(name)
        becomes(theme)
        tellSaved(theme, problems, "has your current look now")
    } catch (e) {
        failed(e, "This theme can't be updated")
    }
}

export async function removeTheme(theme: FolderTheme) {
    try {
        tell(`“${theme.name}” is ${(await deleteTheme(theme)) ? "in the trash" : "deleted"}`)
    } catch (e) {
        failed(e, "This theme can't be deleted")
    }
}

/** Opens a file dialog. The settings window has to make room, because it covers everything. */
async function choose(open: (dialog: Gtk.FileDialog, done: (path: string | null) => void) => void, title: string, endings = [ENDING]) {
    const place = currentPlace()
    closePopup("settings")
    const filter = new Gtk.FileFilter({ name: endings.map((ending) => `*${ending}`).join(", ") })
    for (const ending of endings) filter.add_suffix(ending.slice(1))
    const path = await new Promise<string | null>((resolve) => open(new Gtk.FileDialog({ title, defaultFilter: filter }), resolve))
    openPopup("settings", place)
    return path
}

const pathOf = (finish: () => Gio.File | null) => {
    try {
        return finish()?.get_path() ?? null
    } catch {
        return null // cancelled
    }
}

const chooseFile = (title: string, endings: string[]) =>
    choose((dialog, done) => dialog.open(null, null, (_, res) => done(pathOf(() => dialog.open_finish(res)))), title, endings)

const hasCommands = (theme: FolderTheme) => Object.keys(theme.commands ?? {}).length > 0
const listed = (parts: (string | false)[]) => parts.filter(Boolean).join(", ").replace(/, ([^,]*)$/, " and $1")

export function shareTheme(theme: FolderTheme) {
    if (isHarmless(theme)) return void share(theme, true)
    const parts = [theme.pictures.length > 0 && "pictures", theme.css.length > 0 && "CSS", theme.fonts.length > 0 && "fonts", hasCommands(theme) && "commands"]
    const madeByOthers = listed(parts.filter((p) => p === "pictures" || p === "fonts"))
    offer(`Share “${theme.name}”`, [
        {
            icon: "public",
            title: "For everybody",
            hint: `Only colors and layout, without ${listed(parts)}. You can post this file anywhere.`,
            onChoose: () => void share(theme, false),
        },
        {
            icon: "group",
            title: "With everything",
            hint: `The file also has your ${listed(parts)}.${madeByOthers ? ` Check that you may share the ${madeByOthers}.` : ""}`,
            onChoose: () => void share(theme, true),
        },
    ])
}

async function share(theme: FolderTheme, withFiles: boolean) {
    const chosen = await choose((dialog, done) => {
        dialog.set_initial_name(`${theme.name}${ENDING}`)
        dialog.save(null, null, (_, res) => done(pathOf(() => dialog.save_finish(res))))
    }, "Share this theme")
    if (!chosen) return
    try {
        await exportTheme(theme, chosen.endsWith(ENDING) ? chosen : chosen + ENDING, withFiles)
        tell("The file is ready to share")
    } catch (e) {
        failed(e, "The file can't be saved there")
    }
}

export async function addTheme(path?: string) {
    const chosen = path ?? (await chooseFile("Add a theme", [ENDING]))
    if (!chosen) return
    try {
        const theme = await importTheme(chosen)
        tell(`“${theme.name}” added to your themes`)
        useTheme(theme)
    } catch (e) {
        failed(e, "This theme can't be added")
    }
}

/** For `ags request theme add <file>` */
export function addFromCommand(path: string) {
    if (popupOpen("settings").peek()) goTo("theme")
    else openPopup("settings", "theme")
    const whole = localPath(expandHome(path))
    if (whole) void addTheme(whole)
    else tell("Write the whole path of the file, which starts with / or ~", true)
}

/**
 * Makes your own version of a ready-made theme, with a usual name when `name` is empty. When that one is in use, the copy takes its
 * place. Returns null when it didn't work.
 */
export async function makeCopy(theme: ReadyTheme, name = "") {
    try {
        const wasInUse = themeInUse.peek() === theme.name
        const copy = await copyTheme(theme, name || undefined)
        if (wasInUse) becomes(copy, settings.wallpaper.current.peek() === theme[settings.theme.mode.peek()].wallpaper)
        tell(`“${copy.name}” is one of your themes now`)
        return copy
    } catch (e) {
        failed(e, "This theme can't be copied")
        return null
    }
}

/** Asks for one of your themes, or null for all themes. `without` = where it is already */
function offerPlace(title: string, onChoose: (to: FolderTheme | null) => void, without?: FolderTheme | "all" | null) {
    const themes = folderThemes.peek().filter((t) => canEdit(t) && !(without && without !== "all" && without.name === t.name))
    const choices = [
        ...themes.map((t) => ({ icon: "palette", title: t.name, onChoose: () => onChoose(t) })),
        ...(without === "all" ? [] : [{ icon: "css", title: "All themes", hint: "It stays on whichever theme you use.", onChoose: () => onChoose(null) }]),
    ]
    if (choices.length) offer(title, choices)
    else tell("Make a theme of your own first, in the theme editor", true)
}

const placeOf = (to: FolderTheme | null) => (to ? `in “${to.name}” now` : "on for all themes now")

/** Asks where a copy of a style should go. */
export function offerCopy(id: StyleId) {
    const copy = async (to: FolderTheme | null) => {
        try {
            const { name, problems } = await copyStyle(id, to)
            const done = `“${name}” is ${placeOf(to)}`
            if (problems.length) console.warn(`copy of ${id}:\n${problems.join("\n")}`)
            tell(problems.length ? `${done}, but a part is missing. ${problems[0]}` : done, problems.length > 0)
        } catch (e) {
            failed(e, "This style can't be copied")
        }
    }
    offerPlace(`Copy “${styleName(id)}” to`, (to) => void copy(to), id.startsWith("own/") ? "all" : themeOf(id))
}

export const offerExample = (title: string, css: string) =>
    offerPlace(`Add “${title}” to`, (to) => {
        const id = to ? addThemeStyle(themeCalled(to.name) ?? to, title, css) : addStyle(title, css)
        if (id) tell(`“${title}” is ${placeOf(to)}`)
        else tell("The shell can't change this theme", true)
    })

/** Returns the name that styles use for it, or null. */
export async function addThemePicture(theme: FolderTheme, path: string) {
    try {
        return await addFile(theme, path, "pictures")
    } catch (e) {
        failed(e, "This picture can't be added")
        return null
    }
}

export async function addThemeFont(theme: FolderTheme) {
    const path = await chooseFile("Add a font", [".ttf", ".otf", ".ttc", ".otc", ".woff", ".woff2"])
    if (!path) return
    try {
        await addFile(theme, path, "fonts")
    } catch (e) {
        failed(e, "This font can't be added")
    }
}

export async function removeThemeFile(theme: FolderTheme, name: string) {
    try {
        const isInTrash = await removeFile(theme, name)
        tell(`“${name.replace(/^.*\//, "")}” is ${isInTrash ? "in the trash" : "deleted"}`)
    } catch (e) {
        failed(e, "This file can't be deleted")
    }
}
