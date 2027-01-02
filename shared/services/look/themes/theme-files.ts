// Saves the current look as a theme with everything that it needs, puts your changes into a theme, copies styles from one theme to
// another. What is in those folders, and who may use it, is in theme-folders.ts. One file for others is in theme-sharing.ts.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { ColorOverrides } from "../../../lib/color"
import { packCss } from "../../../lib/css/own-css"
import { readBytes, writeBytes } from "../../../lib/files/bytes"
import { copyWithoutNotes, KEPT_ENDING } from "../../../lib/pictures/clean-picture"
import { isPicture } from "../../../lib/pictures/image"
import { READY_THEME_FOLDER } from "../../../lib/pictures/pictures"
import { debounce, ensureDir, exists, sh, writeText } from "../../../lib/util"
import { savedCommands } from "../../../settings/commands"
import { settings } from "../../../settings/options"
import { baseValues, same, setBaseValues } from "../../../settings/store"
import { Changes, Look } from "../../../settings/types"
import { sourceColor } from "../palette"
import { addStyle, addThemeStyle, loadThemeFonts, STYLE_DIR, StyleId, stylesOf, styleSource, StyleSource, stylesToSave, styleText, themeProblems, titleOf } from "../css/custom-css"
import { isSameFont } from "../fonts/fonts"
import { canCopy, keepPicture } from "../pictures"
import { activeTheme, AnyTheme, COLORS, hasVersions, isFromWallpaper, Mode, readyVersions, themeWithId, WALLPAPER } from "./active-theme"
import { READY_THEMES, readyData, readyFiles, readyOriginal } from "./ready-themes"
import { allowTheme, canEdit, changeTheme, CREDITS, cssFile, DATA, FolderTheme, folderThemes, forgetTheme, hasAllowedCommands, initThemeFolders, isThemeFile, Original, PICTURE_KEYS, readyPicture, refreshThemes, STYLE, themeChanges, ThemeData, themeFile, themeIn, Version, withPictures } from "./theme-folders"
import { familiesOf, themeFontFiles, themesWithFonts } from "./theme-fonts"
import { forgetUndo, lookIn } from "./theme-in-use"
import { creditsIn, deleteFolder, file, folderOf, freePlace, inTurn, isFontFile, makeFolder, MAX_FONT, nameFor, pickData, problemOf, rootOf, shortened, sizeOf, themeAt, ThemeError, toTrash } from "./theme-storage"

// ---------------------------------------------------------------- saving

const isSame = (a: string, b: string) => {
    const [one, two] = [a, b].map((path) => GLib.MappedFile.new(path, false).get_bytes())
    return one.equal(two)
}

type Kind = "pictures" | "fonts"

/** Collects files for a folder and gives each a name that no other one has. `into` = a folder that has files already. */
function collector(into = "") {
    const files = new Map<string, string>()
    const add = (path: string, kind: Kind) => {
        const known = files.get(`${kind} ${path}`)
        if (known) return known
        const [, stem, ending = ""] = GLib.path_get_basename(path).match(/^(.+?)(\.\w{1,5})?$/u)!
        const clean = shortened(stem.replace(/[^\p{L}\p{N} ._-]/gu, "-").replace(/^[^\p{L}\p{N}]+/u, ""), 60) || kind
        const end = kind === "fonts" || KEPT_ENDING.test(ending) ? ending.toLowerCase() : ".png"
        const taken = new Set([...files.values()].map((n) => n.toLowerCase()))
        let name = `${kind}/${clean}${end}`
        const own = themeAt(into)
        const isTaken = () => taken.has(name.toLowerCase()) || !!(own && readyPicture(own, name)) || (into !== "" && exists(`${into}/${name}`) && !isSame(path, `${into}/${name}`))
        for (let i = 2; isTaken(); i++) name = `${kind}/${clean} ${i}${end}`
        files.set(`${kind} ${path}`, name)
        return name
    }
    const copy = async (folder: string, onProblem: (text: string) => void) => {
        for (const kind of ["pictures", "fonts"]) if ([...files.keys()].some((k) => k.startsWith(kind))) ensureDir(`${folder}/${kind}`)
        for (const [key, name] of files) {
            const path = key.slice(key.indexOf(" ") + 1)
            const isFont = name.startsWith("fonts/")
            // Then it's the same one, see above.
            if (into && exists(`${folder}/${name}`)) continue
            if (!isThemeFile(name)) onProblem(`A theme can't have this kind of file: ${path}`)
            else if (isFont && !isFontFile(path)) onProblem(`This isn't a font: ${path}`)
            else if (isFont) file(path).copy(file(`${folder}/${name}`), Gio.FileCopyFlags.NOFOLLOW_SYMLINKS, null, null)
            else if (!canCopy(path) || !(await copyWithoutNotes(path, `${folder}/${name}`, true))) onProblem(`This picture can't be copied: ${path}`)
        }
    }
    /** Where they are from */
    const sources = () => [...files.keys()].map((key) => key.slice(key.indexOf(" ") + 1))
    return { add, copy, sources }
}

/** Whether it's one of the files of a theme. A path can start with the folder and still lead out of it. */
function isFileOf(folder: string, path: string) {
    const name = path.slice(folder.length + 1)
    if (!path.startsWith(`${folder}/`) || !isThemeFile(name)) return false
    const own = themeAt(folder)
    return own ? themeFile(own, name) === path : folder.startsWith(`${READY_THEME_FOLDER}/`)
}

/** For packCss(). A style of a theme can't bring along files from another place, because it may come from somebody else. */
const taker = (files: ReturnType<typeof collector>, folder: string, before: string, onProblem: (text: string) => void) => (named: string, kind: "picture" | "font") => {
    const own = themeAt(folder)
    // Your styles for a ready-made theme can use its pictures.
    const path = (own && named.startsWith(`${folder}/`) && !exists(named) && readyPicture(own, named.slice(folder.length + 1))) || named
    if (path !== named) return before + files.add(path, `${kind}s`)
    if (!folder || isFileOf(folder, path)) return before + files.add(path, `${kind}s`)
    onProblem(`This isn't in the folder of the theme: ${path}`)
    return null
}

/** The files of a font: normal, bold, and both in italics. Those of an installed one first. */
async function fontFiles(name: string) {
    const kinds = ["weight=80", "weight=200", "weight=80:slant=100", "weight=200:slant=100"]
    const found = new Set<string>()
    for (const kind of kinds) {
        const [path = "", families = ""] = (await sh(["fc-match", "-f", "%{file}\t%{family}", "--", `${name.replace(/[\\:,-]/g, "\\$&")}:${kind}`])).split("\t")
        // Something else is used when it isn't there.
        if (!families.split(",").some((f) => isSameFont(f, name)) || !exists(path)) continue
        if (sizeOf(path) <= MAX_FONT) found.add(path)
    }
    return found.size ? [...found] : themeFontFiles(name)
}

/** Who made the pictures of a theme, also of those that you added to a ready-made one */
function creditsOf({ ready, own, changes }: AnyTheme) {
    const texts = [ready ? creditsIn(`${READY_THEME_FOLDER}/${ready.folder}`) : null, creditsIn(folderOf(own ?? changes))].filter(Boolean)
    return texts.length ? texts.join("\n\n") : null
}

/** Who made the pictures that were taken from other themes, together with what is known already */
function withCreditsOf(paths: string[], known: string | null) {
    const themes = new Set([...READY_THEMES.map((t) => `${READY_THEME_FOLDER}/${t.folder}`), ...[...folderThemes.peek(), ...themeChanges.peek()].map(folderOf)])
    const folders = new Set(paths.map((path) => GLib.path_get_dirname(GLib.path_get_dirname(path))).filter((folder) => themes.has(folder)))
    const texts = [known, ...[...folders].map(creditsIn)]
    return texts.reduce<string>((all, text) => (!text || all.includes(text) ? all : all ? `${all}\n\n${text}` : text), "")
}

type Contents = {
    look: Look
    versions: ThemeData["versions"]
    styles: StyleSource[]
    commands: Record<string, string>
    /** A theme whose fonts come along, because they may not be installed */
    fontsOf?: FolderTheme
    credits: string | null
    original?: Original
}

async function write(place: string, { look, versions, styles, commands, fontsOf: from, credits, original }: Contents, isAllowedToRun: boolean) {
    const problems: string[] = []
    const files = collector()
    const theme = await makeFolder(place, async (folder) => {
        const picture = (path: string) => {
            if (!path.startsWith("/")) return path
            if (isPicture(path)) return files.add(path, "pictures")
            problems.push(`This picture can't be copied: ${path}`)
            return ""
        }
        const data: ThemeData = { id: GLib.uuid_string_random()!, look: withPictures(look, picture), original }
        if (versions) {
            const { dark, light } = versions
            data.versions = { dark: { ...dark, wallpaper: picture(dark.wallpaper) }, light: { ...light, wallpaper: picture(light.wallpaper) } }
        }
        if (Object.keys(commands).length) data.commands = commands

        // The theme may have older copies of yours already.
        const isOlder = (s: StyleSource) => !s.isBase && s.folder !== "" && styles.some((yours) => !yours.folder && yours.name === s.name)
        const written = styles.filter((s) => s.css.trim() && !isOlder(s))
        if (written.some((s) => !s.isBase)) ensureDir(`${folder}/css`)
        let count = 0
        for (const { name: title, css, base, folder: from, isBase } of written) {
            const place = isBase ? STYLE : cssFile(++count, title)
            const onProblem = (p: string) => problems.push(p)
            const take = taker(files, from, isBase ? "" : "../", onProblem)
            if (!writeText(`${folder}/${place}`, packCss(css, base, take, onProblem, from !== ""))) throw new ThemeError("Your theme can't be saved. Your disk may be full")
        }
        const has = new Set(from?.fonts.map((f) => GLib.path_get_basename(f)))
        for (const font of from?.fonts ?? []) {
            const path = themeFile(from!, font)
            if (path) files.add(path, "fonts")
        }
        for (const key of ["theme.font", "lock.clockFont"]) {
            for (const path of look[key] ? await fontFiles(String(look[key])) : []) if (!has.has(GLib.path_get_basename(path))) files.add(path, "fonts")
        }
        await files.copy(folder, (p) => problems.push(p))
        const allCredits = withCreditsOf(files.sources(), credits)
        if (allCredits) writeText(`${folder}/${CREDITS}`, allCredits)
        if (!writeText(`${folder}/${DATA}`, JSON.stringify(data, null, 2))) throw new ThemeError("Your theme can't be saved. Your disk may be full")
    })
    // It's yours, so there is nothing to ask.
    allowTheme(theme, isAllowedToRun)
    return { theme, problems: [...new Set([...problems, ...themeProblems(theme)])] }
}

/** Commands of bar items, which only go into a theme when you want that */
export const itemCommands = () => Object.fromEntries(Object.entries(savedCommands.peek()).flatMap(([place, c]) => (place.startsWith("item:") ? [[place, c.run]] : [])))

/** Only “From wallpaper” changes its colors with the wallpaper. What is made of it keeps those of the one that you have now. */
const withFixedColors = async (look: Look): Promise<Look> =>
    look["theme.source"] === "wallpaper" ? { ...look, "theme.source": "color", "theme.seed": await sourceColor(String(look[WALLPAPER])) } : look

/** Saves everything that the shell looks like now as a new theme. `withYours` = also your styles for all themes */
export const saveTheme = (name: string, withCommands: boolean, withYours: boolean) =>
    inTurn(async () => {
        refreshThemes()
        const active = activeTheme.peek()
        const now = lookIn(settings.theme.mode.peek())
        const look = isFromWallpaper(active) ? await withFixedColors(now) : now
        const version = (mode: Mode): Version => {
            const { [COLORS]: colors, [WALLPAPER]: wallpaper } = lookIn(mode)
            return { colors: (colors ?? {}) as ColorOverrides, wallpaper: String(wallpaper ?? "") }
        }
        const contents = {
            look,
            versions: hasVersions(active) ? { dark: version("dark"), light: version("light") } : undefined,
            styles: stylesToSave(withYours),
            commands: withCommands ? itemCommands() : {},
            fontsOf: themesWithFonts().find((t) => t.place === (active.own ?? active.changes)?.place),
            credits: creditsOf(active),
            original: originalFor(active),
        }
        return write(freePlace(nameFor(name)), contents, true)
    })

/** What a new theme is made of: the ready-made one in use, or the one that a theme of yours was made of */
const originalFor = ({ ready, own }: AnyTheme) => (ready ? readyOriginal(ready) : own?.original?.from ? own.original : undefined)

/** The folder of a theme that your changes go into. A ready-made one only gets its own when there is something to put in. */
async function folderFor({ own, changes, changesPlace }: AnyTheme) {
    const known = own ?? changes
    if (known && !canEdit(known)) throw new ThemeError(`Allow what is in “${titleOf(known)}” before you change it. To do that, click the theme again`)
    if (known) return known
    if (!changesPlace) throw new ThemeError("This theme only follows your wallpaper. Make a copy to change more")
    const made = await makeFolder(changesPlace, async (folder) => {
        if (!writeText(`${folder}/${DATA}`, JSON.stringify({ look: {} }))) throw new ThemeError("Your changes can't be saved. Your disk may be full")
    })
    allowTheme(made, true)
    return made
}

/** The same for a theme that isn't in use, from its id */
export const editableFolder = (id: string) => inTurn(() => folderFor(themeWithId(id)))

/** Copies files into the folder of a theme, and then changes the rest of it. First next to it, because that has to happen all at once. */
async function addTo(theme: FolderTheme, files: ReturnType<typeof collector>, onProblem: (text: string) => void, change = (_folder: string) => {}) {
    const unfinished = `${rootOf(theme.place)}/.unfinished`
    try {
        deleteFolder(unfinished)
        ensureDir(unfinished)
        await files.copy(unfinished, onProblem)
        const now = changeTheme(theme.place, (folder) => {
            moveFiles(unfinished, folder)
            change(folder)
        })
        if (!now) throw new ThemeError(`The shell can't change “${titleOf(theme)}”`)
        return now
    } finally {
        deleteFolder(unfinished)
    }
}

/** Puts these changes into the theme in use. Everything else in it stays. */
export const saveChanges = (changes: Changes) =>
    inTurn(async () => {
        refreshThemes()
        const active = activeTheme.peek()
        const theme = await folderFor(active)
        const folder = folderOf(theme)
        if (!folder) throw new ThemeError(`The shell can't change “${active.name}”`)
        const problems: string[] = []
        const onProblem = (text: string) => void problems.push(text)
        const files = collector(folder)
        const picture = (path: string) => {
            if (!path.startsWith("/")) return path
            // One of a ready-made theme stays there, so it changes with updates.
            const from = [folder, ...(active.ready ? [`${READY_THEME_FOLDER}/${active.ready.folder}`] : [])].find((f) => isFileOf(f, path))
            if (from) return path.slice(from.length + 1)
            if (isPicture(path)) return files.add(path, "pictures")
            onProblem(`This picture can't be copied: ${path}`)
            return ""
        }
        const [look, dark, light] = [changes.look, changes.dark, changes.light].map((part) => withPictures(part ?? {}, picture))
        const data: ThemeData = { ...pickData(theme), look: { ...theme.look, ...look } }
        const before = theme.versions ?? (active.ready && (Object.keys(dark).length || Object.keys(light).length) ? readyVersions(active.ready) : undefined)
        if (before) {
            const version = (old: Version, part: Look): Version => ({
                colors: (part[COLORS] ?? look[COLORS] ?? old.colors) as ColorOverrides,
                wallpaper: String(part[WALLPAPER] ?? look[WALLPAPER] ?? old.wallpaper),
            })
            data.versions = { dark: version(before.dark, dark), light: version(before.light, light) }
        }
        for (const key of ["theme.font", "lock.clockFont"]) {
            const has = new Set(theme.fonts.map((font) => GLib.path_get_basename(font)))
            for (const path of look[key] ? await fontFiles(String(look[key])) : []) if (!has.has(GLib.path_get_basename(path))) files.add(path, "fonts")
        }
        const credits = withCreditsOf(files.sources(), creditsIn(folder))
        let isWritten = false
        const now = await addTo(theme, files, onProblem, (to) => {
            if (credits) writeText(`${to}/${CREDITS}`, credits, false)
            isWritten = writeText(`${to}/${DATA}`, JSON.stringify(data, null, 2), false)
        })
        if (!isWritten) throw new ThemeError("Your changes can't be saved. Your disk may be full")
        return { theme: now, problems: [...new Set(problems)] }
    })

/** Makes another theme of yours out of one, as it is saved. */
export const copyTheme = (id: string, name: string) =>
    inTurn(async () => {
        refreshThemes()
        const theme = themeWithId(id)
        if (isFromWallpaper(theme)) {
            const wallpaper = settings.wallpaper.current.peek()
            const look = await withFixedColors({ "theme.source": "wallpaper", "theme.scheme": settings.theme.scheme.peek(), "theme.overrides": {}, [WALLPAPER]: wallpaper })
            return (await write(freePlace(nameFor(name)), { look, versions: undefined, styles: [], commands: {}, credits: null }, true)).theme
        }
        const { ready, own, changes } = theme
        const folder = own ?? changes
        if (folder && !canEdit(folder)) throw new ThemeError(`Allow what is in “${theme.name}” before you copy it. To do that, click the theme`)
        const copy = await makeFolder(freePlace(nameFor(name)), async (to) => {
            // Yours are the newer ones.
            const all = ready ? readyFiles(ready) : new Map<string, string>()
            for (const name of folder ? [...folder.css, ...folder.pictures, ...folder.fonts] : []) all.set(name, themeFile(folder!, name) ?? "")
            for (const [name, path] of all) {
                if (!path) continue
                ensureDir(GLib.path_get_dirname(`${to}/${name}`))
                await writeBytes(`${to}/${name}`, await readBytes(path))
            }
            const data: ThemeData = own ? pickData(own) : { look: {} }
            if (ready) {
                const { look, versions } = readyData(ready)
                const yours = changes?.versions
                const wallpaper = changes?.look[WALLPAPER]
                const both = (mode: Mode): Version => ({
                    colors: yours?.[mode].colors ?? versions[mode].colors,
                    wallpaper: yours?.[mode].wallpaper || String(wallpaper ?? versions[mode].wallpaper),
                })
                data.look = { ...look, ...changes?.look }
                data.versions = { dark: both("dark"), light: both("light") }
            }
            data.original = originalFor(theme)
            data.id = GLib.uuid_string_random()!
            const credits = creditsOf(theme)
            if (credits) writeText(`${to}/${CREDITS}`, credits)
            if (!writeText(`${to}/${DATA}`, JSON.stringify(data, null, 2))) throw new ThemeError("The copy can't be saved. Your disk may be full")
        })
        allowTheme(copy, folder ? hasAllowedCommands(folder) : true)
        return copy
    })

// ---------------------------------------------------------------- styles

/** Fonts of a theme that a style names. Only the theme loads them, so the style has to bring them along. */
async function fontsIn({ css, folder }: StyleSource, theme: FolderTheme | undefined) {
    const found: { path: string; family: string }[] = []
    for (const font of theme?.fonts ?? []) {
        const path = `${folder}/${font}`
        const family = (await familiesOf(path)).find((f) => css.toLowerCase().includes(f.toLowerCase()))
        if (family) found.push({ path, family })
    }
    return found
}

/** Copies a style with its pictures and fonts to one of your themes, or to those for all themes when `to` is null. */
export const copyStyle = (id: StyleId, to: FolderTheme | null) =>
    inTurn(async () => {
        const source = styleSource(id)
        const problems: string[] = []
        const onProblem = (p: string) => problems.push(p)
        const target = to ? folderOf(to) : STYLE_DIR
        if (!target || (to && !canEdit(to))) throw new ThemeError(`“${to && titleOf(to)}” can't be changed before you allow what is in it`)
        const files = collector(target)
        let css = packCss(source.css, source.base, taker(files, source.folder, to ? "../" : "", onProblem), onProblem, source.folder !== "")
        for (const { path, family } of await fontsIn(source, themeAt(source.folder))) {
            const name = files.add(path, "fonts")
            if (!to) css = `@font-face { font-family: "${family}"; src: url("${name}"); }\n${css}`
        }
        if (!to) {
            await files.copy(target, onProblem)
            return { name: source.name, problems, id: addStyle(source.name, css) }
        }
        // First next to the theme, because its files can only be changed all at once.
        const unfinished = `${rootOf(to.place)}/.unfinished`
        try {
            deleteFolder(unfinished)
            ensureDir(unfinished)
            await files.copy(unfinished, onProblem)
            const credits = source.folder ? withCreditsOf(files.sources(), creditsIn(target)) : ""
            const added = addThemeStyle(to, source.name, css, (folder) => {
                moveFiles(unfinished, folder)
                if (credits) writeText(`${folder}/${CREDITS}`, credits, false)
            })
            if (!added) throw new ThemeError(`The shell can't change “${titleOf(to)}”`)
            return { name: source.name, problems, id: added }
        } finally {
            deleteFolder(unfinished)
        }
    })

function moveFiles(from: string, to: string) {
    for (const kind of ["pictures", "fonts"]) {
        if (!exists(`${from}/${kind}`)) continue
        ensureDir(`${to}/${kind}`)
        const all = file(`${from}/${kind}`).enumerate_children("standard::name", 0, null)
        for (const info of all) {
            const name = `${kind}/${info.get_name()}`
            if (exists(`${to}/${name}`)) GLib.unlink(`${from}/${name}`)
            else file(`${from}/${name}`).move(file(`${to}/${name}`), Gio.FileCopyFlags.NONE, null, null)
        }
    }
}

/** Puts a picture or a font into a theme. Returns its name there. */
export const addFile = (theme: FolderTheme, path: string, kind: Kind) =>
    inTurn(async () => {
        const folder = folderOf(theme)
        const isFine = kind === "pictures" ? isPicture(path) : !problemOf("fonts/", await readBytes(path))
        if (!folder || !isFine) throw new ThemeError(kind === "pictures" ? "The shell can't use this picture" : "The shell can't use this font")
        const files = collector(folder)
        const name = files.add(path, kind)
        const now = await addTo(theme, files, (problem) => {
            throw new ThemeError(problem)
        })
        if (kind === "fonts") loadThemeFonts(now)
        return name
    })

const isInStyles = (theme: FolderTheme, text: string) => {
    const styles = stylesOf(theme).map((id) => styleText(id).toLowerCase())
    return [text, encodeURI(text)].some((t) => styles.some((css) => css.includes(t.toLowerCase())))
}

/** Why a picture has to stay in a theme, or "" when nothing uses it */
export function pictureUse(theme: FolderTheme, name: string): string {
    const title = GLib.path_get_basename(name)
    const used = new Set([theme.versions?.dark.wallpaper, theme.versions?.light.wallpaper])
    for (const look of [theme.look, lookIn("dark"), lookIn("light")]) withPictures(look, (p) => (used.add(p), p))
    if (used.has(name)) return `This theme uses “${title}” as a background or next to a bar, so it has to stay`
    if (used.has(themeFile(theme, name) ?? "")) return `“${title}” is on your screen now, as a background or next to a bar. Choose another picture there first`
    return isInStyles(theme, title) ? `A style of this theme uses “${title}”. Take the picture out of the style first` : ""
}

/** Takes a picture or a font out of a theme, but not one that the theme or the screen needs. Returns whether it's in the trash now. */
export const removeFile = ({ place }: FolderTheme, name: string) =>
    inTurn(async () => {
        const theme = themeIn(place)
        const path = theme && themeFile(theme, name)
        if (!theme || !path) throw new ThemeError("This file doesn't exist anymore")
        const refuse = (why: string) => {
            throw new ThemeError(why)
        }
        if (name.startsWith("fonts/")) {
            const families = await familiesOf(path)
            const { font } = settings.theme
            const { clockFont } = settings.lock
            const chosen = [theme.look["theme.font"], theme.look["lock.clockFont"], font.peek(), clockFont.peek()].map(String)
            if (families.some((f) => chosen.some((c) => isSameFont(c, f)))) refuse(`“${families[0]}” is the font of this theme or of the shell. Choose another font first`)
            if (families.some((f) => isInStyles(theme, f))) refuse(`A style of this theme uses “${families[0]}”. Take the font out of the style first`)
        } else {
            const why = pictureUse(theme, name)
            if (why) refuse(why)
        }
        let isInTrash = false
        if (!changeTheme(place, () => (isInTrash = toTrash(path)))) refuse(`The shell can't change “${titleOf(theme)}”`)
        return isInTrash
    })

// ---------------------------------------------------------------- deleting

/** You may use pictures of a theme in all themes, or in changes that you didn't save. They stay as they are when the theme doesn't. */
export async function keepUsed(folder: string | null) {
    const { unsaved } = settings.theme
    const kept = new Map<string, string>()
    const change = (to: (p: string) => string) => {
        const changes = Object.fromEntries(Object.entries(unsaved.peek()).map(([section, look]) => [section, withPictures(look, to)]))
        return { changes, base: withPictures(baseValues(PICTURE_KEYS), to) }
    }
    change((p) => {
        if (folder && p.startsWith(`${folder}/`)) kept.set(p, p)
        return p
    })
    for (const path of kept.keys()) kept.set(path, await keepPicture(path))
    if (!kept.size) return
    const { changes, base } = change((p) => kept.get(p) ?? p)
    setBaseValues(PICTURE_KEYS, base)
    unsaved.set(changes)
}

/** Also for your changes to a ready-made theme, which is as it came then. Returns whether it's in the trash now. */
export async function deleteTheme(theme: FolderTheme) {
    const folder = folderOf(theme)
    if (!folder) return false
    await keepUsed(folder)
    // Only the link when it is one. What is in the other place stays there.
    const isInTrash = toTrash(`${rootOf(theme.place)}/${theme.name}`)
    forgetTheme(theme.place)
    forgetUndo(theme.place)
    refreshThemes()
    return isInTrash
}

// ---------------------------------------------------------------- start

export function initThemes() {
    const refresh = debounce(500, refreshThemes)
    initThemeFolders(refresh)
}
