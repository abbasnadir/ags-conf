// Using, saving, sharing, adding, copying and deleting themes. What a theme brings besides colors has to be allowed first.
import { Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import { createState } from "gnim"
import { activeTheme, AnyTheme, checkedLook, folderOfActive, FROM_WALLPAPER, isFromWallpaper, themeWithId, waitsForOk } from "../../../../shared/services/look/themes/active-theme"
import { addMainStyle, addStyle, addThemeStyle, StyleId, styleName, themeOf, titleOf } from "../../../../shared/services/look/css/custom-css"
import { addFile, copyStyle, copyTheme, deleteTheme, editableFolder, removeFile, saveChanges, saveTheme } from "../../../../shared/services/look/themes/theme-files"
import {
    allowTheme,
    canEdit,
    FolderTheme,
    folderThemes,
    hasAllowedCommands,
    hasCommands,
    isChanges,
    isHarmless,
    isSameTheme,
    themeIn,
} from "../../../../shared/services/look/themes/theme-folders"
import { changesToSave, discardChanges, hasChanges, useForAll, useRest, useCopy, useTheme, whileSaving, withoutStyles } from "../../../../shared/services/look/themes/theme-in-use"
import { addShared, ENDING, exportTheme, olderVersion, readTheme, Shared, updateFromReady, updateShared } from "../../../../shared/services/look/themes/theme-sharing"
import { ThemeError } from "../../../../shared/services/look/themes/theme-storage"
import { settings } from "../../../../shared/settings/options"
import { GROUPS } from "../../../../shared/settings/scopes"
import { options, same } from "../../../../shared/settings/store"
import { localPath } from "../../../../shared/lib/pictures/image"
import { expandHome } from "../../../../shared/lib/util"
import { closePopup, openPopup, popupOpen } from "../../../../shared/services/popups"
import { tell } from "../../feedback"
import { currentPlace, goTo } from "../../nav"
import { offer, offerName } from "../../Offer"

const [question, setQuestion] = createState<FolderTheme | null>(null)
/** The theme whose files and commands wait for an answer. Its colors are in use already. */
export { question as themeQuestion }

function failed(e: unknown, text: string) {
    if (!(e instanceof ThemeError)) console.error(`${text}:`, e)
    tell(e instanceof ThemeError ? e.message : text, true)
}

/** Custom CSS that is off would hide what a theme with styles looks like. */
function withCss(change: () => void) {
    change()
    const { enabled } = settings.css
    if (enabled.peek() || settings.theme.plain.peek() || !folderOfActive.peek()?.css.length) return
    enabled.set(true)
    tell("Custom CSS is on again, because this theme has styles")
}

const newest = (id: string) => {
    const theme = themeWithId(id)
    return theme.own ?? theme.changes
}

/** Asks about changes that aren't in the theme in use yet, before something leaves them out. */
function withSaved(without: string, next: () => void) {
    const active = activeTheme.peek()
    if (!hasChanges.peek()) return next()
    offer(`You changed “${active.name}”`, [
        { icon: "save", title: isFromWallpaper(active) ? "Save it as a new theme" : "Save the changes", onChoose: () => saveMine(next) },
        { icon: "close", title: without, onChoose: next },
    ])
}

/** What a click on a theme does. Another theme would throw away what you changed, so that asks first. */
export function pickTheme(id: string) {
    const active = activeTheme.peek()
    if (active.id === id && settings.theme.selected.peek() === id) {
        const folder = newest(id)
        if (folder && waitsForOk(folder)) setQuestion(folder)
        else withCss(() => useRest(false))
        return
    }
    withSaved("Don't save", () => switchTo(id))
}

function switchTo(id: string) {
    const folder = newest(id)
    withCss(() => useTheme(id, !!folder && hasAllowedCommands(folder)))
    if (folder && waitsForOk(folder)) return setQuestion(folder)
    setQuestion(null)
    if (folder) offerLayout(folder)
}

export function allowAll(commands: boolean) {
    const theme = question.peek()
    setQuestion(null)
    if (!theme) return
    if (!isSameTheme(theme)) {
        const now = themeIn(theme.place)
        if (now && !isHarmless(now)) setQuestion(now)
        return tell(`The files of “${titleOf(theme)}” have just changed. Check them again`, true)
    }
    allowTheme(theme, commands)
    withCss(() => useRest(commands))
    offerLayout(theme)
}

/** False when there was no question. */
export function refuseTheme() {
    const theme = question.peek()
    setQuestion(null)
    if (theme) offerLayout(theme)
    return theme !== null
}

/** A theme that was just added, until you answered whether you also want its bars */
let added = ""

/** Themes never move the items of your bars by themselves. */
function offerLayout(theme: FolderTheme) {
    if (theme.place !== added) return
    added = ""
    const look = Object.fromEntries(Object.entries(checkedLook(theme.look)).filter(([key, value]) => LAYOUT.includes(key) && !same(value, options.get(key)?.peek())))
    if (!Object.keys(look).length) return
    offer(`“${theme.name}” has its own layout for the bars and the sidebar`, [
        { icon: "view_week", title: "Use its layout", hint: "This replaces your own layout in all themes. You can undo this.", onChoose: () => useForAll(look) },
        { icon: "close", title: "Keep my layout", onChoose: () => {} },
    ])
}
const LAYOUT = GROUPS.filter((g) => g.usual === "all").flatMap((g) => g.keys)

// ---------------------------------------------------------------- saving

/** Saves the current look as a new theme, which is in use from then on. Returns whether it worked. */
export async function saveCurrent(name: string, withCommands: boolean, withYours: boolean) {
    try {
        const { theme, problems } = await saveTheme(name, withCommands, withYours)
        useTheme(theme.place)
        tellSaved(theme, problems, "is one of your themes now")
        return true
    } catch (e) {
        failed(e, "Your theme can't be saved")
        return false
    }
}

function tellSaved(theme: FolderTheme, problems: string[], done: string) {
    const name = titleOf(theme)
    if (!problems.length) return tell(`“${name}” ${done}`)
    const more = problems.length > 1 ? ` There are ${problems.length - 1} more like this.` : ""
    console.warn(`theme ${name}:\n${problems.join("\n")}`)
    tell(`“${name}” ${done}, but not everything can be in a theme. ${problems[0]}.${more}`, true)
}

/** Puts what you changed into the theme in use, or into a new one when that only follows the wallpaper. `then` only runs when it worked. */
export async function saveMine(then: () => void = () => {}) {
    if (isFromWallpaper(activeTheme.peek())) return offerName("Save as a new theme", "My theme", async (name) => void ((await saveCurrent(name, false, false)) && then()))
    const changes = changesToSave()
    try {
        const { theme, problems } = await whileSaving(changes, () => saveChanges(changes))
        tellSaved(theme, problems, "has your changes now")
    } catch (e) {
        return failed(e, "Your changes can't be saved")
    }
    then()
}

/** The same from another window. The Customize window only opens when there is something to ask or to tell. */
export async function saveFromElsewhere() {
    let isSaved = false
    await saveMine(() => (isSaved = true))
    if (!isSaved) openPopup("settings", "theme")
}

/** What the pencil of a theme does. Nobody should change a ready-made one without knowing. */
export function editTheme(id: string) {
    const theme = themeWithId(id)
    if (theme.own) return goTo(`theme/${id}`)
    if (isFromWallpaper(theme)) return offerThemeCopy(theme, true)
    offer(`Edit “${theme.name}”`, [
        { icon: "content_copy", title: "Make a copy to edit", hint: `The copy is one of your own themes, and “${theme.name}” stays as it is.`, onChoose: () => offerThemeCopy(theme, true) },
        { icon: "edit", title: `Change “${theme.name}” itself`, hint: "You can reset it to the original later.", onChoose: () => goTo(`theme/${id}`) },
    ])
}

/** Asks for a name, and opens the copy. `toEdit` = you also go on with the copy when you use the theme */
export function offerThemeCopy(theme: AnyTheme, toEdit = false) {
    if (toEdit || activeTheme.peek().id !== theme.id) return askCopyName(theme, toEdit)
    withSaved("Copy without them", () => askCopyName(theme, false))
}

const askCopyName = ({ id, name }: AnyTheme, toEdit: boolean) =>
    offerName(`Copy “${name}”`, `My ${name}`, async (chosen) => {
        try {
            const copy = await copyTheme(id, chosen)
            if (toEdit && activeTheme.peek().id === id) withCss(() => useCopy(copy.place))
            tell(`“${copy.name}” is one of your themes now`)
            goTo(`theme/${copy.place}`)
        } catch (e) {
            failed(e, "This theme can't be copied")
        }
    })

export async function removeTheme(theme: FolderTheme) {
    try {
        // Its pictures would be gone from the screen.
        if (activeTheme.peek().id === theme.place) useTheme(FROM_WALLPAPER)
        tell(`“${theme.name}” is ${(await deleteTheme(theme)) ? "in the trash" : "deleted"}`)
    } catch (e) {
        failed(e, "This theme can't be deleted")
    }
}

/** For a ready-made theme that you changed */
export const offerReset = ({ id, name, changes }: AnyTheme) =>
    offer(`Reset “${name}” to the original?`, [
        {
            icon: "restart_alt",
            title: "Move everything I saved in it to the trash",
            hint: "These are your colors, CSS, pictures and fonts in this theme.",
            onChoose: async () => {
                try {
                    if (changes) await deleteTheme(changes)
                    if (activeTheme.peek().id === id) discardChanges()
                    tell(`“${name}” is like the original again`)
                } catch (e) {
                    failed(e, "This theme can't be reset")
                }
            },
        },
    ])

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

const listed = (parts: (string | false)[]) => parts.filter(Boolean).join(", ").replace(/, ([^,]*)$/, " and $1")

export function shareTheme({ place }: FolderTheme) {
    if (activeTheme.peek().id !== place) return offerShare(place)
    withSaved("Share without them", () => offerShare(place))
}

function offerShare(place: string) {
    const theme = themeIn(place)
    if (!theme) return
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
        const shared = await readTheme(chosen)
        const older = olderVersion(shared)
        if (!older) return await addNew(shared)
        offer(`You have “${older.name}” already`, [
            { icon: "sync", title: "Update this theme", hint: "What you changed in it stays.", onChoose: () => void update(older, shared) },
            { icon: "library_add", title: "Keep both", hint: "The new one gets a number behind its name.", onChoose: () => void addNew(shared) },
        ])
    } catch (e) {
        failed(e, "This theme can't be added")
    }
}

/** For a theme of yours that was made of a ready-made one */
export async function updateCopy(theme: FolderTheme) {
    try {
        await updateFromReady(theme)
        tell(`“${theme.name}” is up to date`)
    } catch (e) {
        failed(e, "This theme can't be updated")
    }
}

async function addNew(shared: Shared) {
    try {
        const theme = await addShared(shared)
        added = theme.place
        tell(`“${theme.name}” added to your themes`)
        pickTheme(theme.place)
    } catch (e) {
        failed(e, "This theme can't be added")
    }
}

async function update(older: FolderTheme, shared: Shared) {
    try {
        const theme = await updateShared(older, shared)
        tell(`“${theme.name}” is up to date`)
        if (activeTheme.peek().id !== theme.place) return pickTheme(theme.place)
        if (!waitsForOk(theme)) return
        withoutStyles()
        setQuestion(theme)
    } catch (e) {
        failed(e, "This theme can't be updated")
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

// ---------------------------------------------------------------- styles, pictures and fonts

/** Asks for a theme, or null for all themes. `without` = where it is already */
function offerPlace(title: string, onChoose: (id: string | null) => void, without = "") {
    const active = activeTheme.peek()
    const own = folderThemes.peek().filter(canEdit)
    const choices = [
        ...(active.ready ? [active] : []),
        ...own.map((t) => ({ id: t.place, name: t.name })),
    ].filter(({ id }) => id !== without)
    offer(title, [
        ...choices.map(({ id, name }) => ({ icon: "palette", title: name, hint: id === active.id ? "You use this theme" : undefined, onChoose: () => onChoose(id) })),
        ...(without === "all" ? [] : [{ icon: "css", title: "All themes", hint: "It stays on whichever theme you use.", onChoose: () => onChoose(null) }]),
    ])
}

const where = (theme: FolderTheme | null) => (theme ? `in “${titleOf(theme)}” now` : "on for all themes now")
/** What offerPlace() calls the theme of a style */
function idOf(id: StyleId) {
    if (id.startsWith("own/")) return "all"
    const theme = themeOf(id)
    if (theme && !isChanges(theme)) return theme.place
    return theme ? titleOf(theme) : styleName(id)
}

/** Asks where a copy of a style should go. */
export function offerCopy(id: StyleId) {
    const copy = async (to: string | null) => {
        try {
            const theme = to === null ? null : await editableFolder(to)
            const { name, problems } = await copyStyle(id, theme)
            const done = `“${name}” is ${where(theme)}`
            if (problems.length) console.warn(`copy of ${id}:\n${problems.join("\n")}`)
            tell(problems.length ? `${done}, but a part is missing. ${problems[0]}` : done, problems.length > 0)
        } catch (e) {
            failed(e, "This style can't be copied")
        }
    }
    offerPlace(`Copy “${styleName(id)}” to`, (to) => void copy(to), idOf(id))
}

/** Returns the new style, or null. */
export async function addStyleTo(theme: string, title: string, css = "") {
    try {
        return addThemeStyle(await editableFolder(theme), title, css)
    } catch (e) {
        failed(e, "The shell can't add a style here")
        return null
    }
}

export const offerExample = (title: string, css: string) =>
    offerPlace(`Add “${title}” to`, async (to) => {
        const id = to === null ? addStyle(title, css) : await addStyleTo(to, title, css)
        if (id) tell(`“${title}” is ${where(themeOf(id))}`)
    })

/** Opens a new main style. For a ready-made theme with one it's your own version of that. */
export async function changeMainStyle(name: string) {
    try {
        const id = addMainStyle(await editableFolder(name))
        if (id) goTo(`theme/${id}`)
        else tell("The shell can't change this style", true)
    } catch (e) {
        failed(e, "The shell can't change this style")
    }
}

/** Returns the name that styles use for it, or null. */
export async function addThemePicture(theme: string, path: string) {
    try {
        return await addFile(await editableFolder(theme), path, "pictures")
    } catch (e) {
        failed(e, "This picture can't be added")
        return null
    }
}

export async function addThemeFont(theme: string) {
    const path = await chooseFile("Add a font", [".ttf", ".otf", ".ttc", ".otc", ".woff", ".woff2"])
    if (!path) return
    try {
        await addFile(await editableFolder(theme), path, "fonts")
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
