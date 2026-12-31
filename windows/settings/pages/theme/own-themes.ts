// Using, sharing, adding and deleting your own themes. What a theme brings besides colors has to be allowed first.
import { Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import { createState } from "gnim"
import { applyTheme, selectedName } from "../../../../shared/services/look/saved-themes"
import { deleteTheme, ENDING, exportTheme, importTheme, saveTheme, ThemeError } from "../../../../shared/services/look/theme-files"
import { allowTheme, FolderTheme, hasAllowedCommands, isAllowed, isHarmless } from "../../../../shared/services/look/theme-folders"
import { settings } from "../../../../shared/settings/options"
import { closePopup, openPopup, popupOpen } from "../../../../shared/services/popups"
import { tell } from "../../feedback"
import { currentPlace, goTo } from "../../nav"

const [question, setQuestion] = createState<FolderTheme | null>(null)
/** The theme whose files and commands wait for an answer. Its colors are in use already. */
export { question as themeQuestion }

function failed(e: unknown, text: string) {
    if (!(e instanceof ThemeError)) console.error(`${text}:`, e)
    tell(e instanceof ThemeError ? e.message : text, true)
}

function apply(theme: FolderTheme, use: { files: boolean; commands: boolean }, isRest = false) {
    if (applyTheme(theme, use, isRest)) tell("The theme has its own styles, so yours are off now. You can turn them on again in Customize > Custom CSS")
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

export async function saveCurrent(name: string, withCommands: boolean) {
    try {
        const { theme, problems } = await saveTheme(name, withCommands)
        // It's what is on the screen.
        settings.theme.selected.set(selectedName(theme))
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

export async function shareTheme(theme: FolderTheme) {
    const chosen = await choose((dialog, done) => {
        dialog.set_initial_name(`${theme.name}${ENDING}`)
        dialog.save(null, null, (_, res) => done(pathOf(() => dialog.save_finish(res))))
    }, "Share this theme")
    if (!chosen) return
    try {
        await exportTheme(theme, chosen.endsWith(ENDING) ? chosen : chosen + ENDING)
        const parts = [theme.pictures.length && "pictures", theme.fonts.length && "fonts", Object.keys(theme.commands ?? {}).length && "commands"].filter(Boolean)
        tell(parts.length ? `Everybody who gets this file also gets your ${parts.join(", ").replace(/, ([^,]*)$/, " and $1")}` : "The file is ready to share")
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
