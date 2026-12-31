// Using, sharing, adding, copying and deleting themes. What a theme brings besides colors has to be allowed first.
import { Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import { createState } from "gnim"
import { readyLook, ReadyTheme } from "../../../../shared/services/look/ready-themes"
import { applyLook, applyTheme, selectedName, themeInUse } from "../../../../shared/services/look/saved-themes"
import { StyleId, styleName, themeOf } from "../../../../shared/services/look/custom-css"
import { addPicture, copyStyle, copyTheme, deleteTheme, ENDING, exportTheme, importTheme, saveTheme, ThemeError } from "../../../../shared/services/look/theme-files"
import { allowTheme, canEdit, FolderTheme, folderThemes, hasAllowedCommands, isAllowed, isHarmless, styleOf } from "../../../../shared/services/look/theme-folders"
import { settings } from "../../../../shared/settings/options"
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

export function useTheme(theme: FolderTheme) {
    if (isAllowed(theme)) return apply(theme, { files: true, commands: hasAllowedCommands(theme) })
    apply(theme, { files: false, commands: false })
    if (!isHarmless(theme)) setQuestion(theme)
}

export function allowAll(commands: boolean) {
    const theme = question.peek()
    setQuestion(null)
    if (!theme) return
    allowTheme(theme, commands)
    apply(theme, { files: true, commands }, true)
}

/** False when there was no question. */
export function refuseTheme() {
    const wasAsked = question.peek() !== null
    setQuestion(null)
    return wasAsked
}

/** For a theme that is a copy of what is on the screen. Only its styles are used from now on, so that you see changes in them. */
function becomes(theme: FolderTheme) {
    settings.theme.selected.set(selectedName(theme))
    if (settings.css.enabled.peek()) settings.theme.style.set(styleOf(theme))
}

export async function saveCurrent(name: string, withCommands: boolean, withYours: boolean) {
    try {
        const { theme, problems } = await saveTheme(name, withCommands, withYours)
        becomes(theme)
        if (!problems.length) return tell(`“${theme.name}” saved in your themes`)
        const more = problems.length > 1 ? ` There are ${problems.length - 1} more like this.` : ""
        console.warn(`theme ${theme.name}:\n${problems.join("\n")}`)
        tell(`“${theme.name}” saved, but not everything can be in a theme. ${problems[0]}.${more}`, true)
    } catch (e) {
        failed(e, "Your theme can't be saved")
    }
}

export async function removeTheme(theme: FolderTheme) {
    await deleteTheme(theme)
    tell(`“${theme.name}” is in the trash`)
}

/** Opens a file dialog. The settings window has to make room, because it covers everything. */
async function choose(open: (dialog: Gtk.FileDialog, done: (path: string | null) => void) => void, title: string) {
    const place = currentPlace()
    closePopup("settings")
    const filter = new Gtk.FileFilter({ name: "Themes" })
    filter.add_pattern(`*${ENDING}`)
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
    const chosen = path ?? (await choose((dialog, done) => dialog.open(null, null, (_, res) => done(pathOf(() => dialog.open_finish(res)))), "Add a theme"))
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
    void addTheme(path)
}

/** Makes your own version of a ready-made theme. When that one is in use, the copy takes its place. Returns null when it didn't work. */
export async function makeCopy(theme: ReadyTheme) {
    try {
        const wasInUse = themeInUse.peek() === theme.name
        const copy = await copyTheme(theme)
        if (wasInUse) becomes(copy)
        tell(`“${copy.name}” is one of your themes now`)
        return copy
    } catch (e) {
        failed(e, "This theme can't be copied")
        return null
    }
}

/** Asks where a copy of a style should go. */
export function offerCopy(id: StyleId) {
    const from = themeOf(id)
    const copy = async (to: FolderTheme | null) => {
        try {
            const { name, problems } = await copyStyle(id, to)
            const where = to ? `in “${to.name}” now` : "on for all themes now"
            if (problems.length) console.warn(`copy of ${id}:\n${problems.join("\n")}`)
            tell(problems.length ? `“${name}” is ${where}, but a part is missing. ${problems[0]}` : `“${name}” is ${where}`, problems.length > 0)
        } catch (e) {
            failed(e, "This style can't be copied")
        }
    }
    const themes = folderThemes.peek().filter((t) => t.name !== from?.name && canEdit(t))
    const isForAll = id.startsWith("own/")
    if (isForAll && !themes.length) return tell("You have no theme of your own yet. Choose a theme below and make a copy of it first", true)
    offer(`Copy “${styleName(id)}” to`, [
        ...(isForAll ? [] : [{ icon: "select_all", title: "All themes", onChoose: () => void copy(null) }]),
        ...themes.map((t) => ({ icon: "palette", title: t.name, onChoose: () => void copy(t) })),
    ])
}

/** Returns the name that styles use for it, or null. */
export async function addThemePicture(theme: FolderTheme, path: string) {
    try {
        return await addPicture(theme, path)
    } catch (e) {
        failed(e, "This picture can't be added")
        return null
    }
}
