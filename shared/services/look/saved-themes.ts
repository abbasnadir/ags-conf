// A look is everything that decides how the shell looks. Themes are looks, and applying one can be undone.
import { createState } from "gnim"
import { savedCommands } from "../../settings/commands"
import { settings } from "../../settings/options"
import { checkedValue, options } from "../../settings/store"
import { Look, SavedTheme } from "../../settings/types"
import { loadThemeFonts, switchStylesOff } from "./custom-css"
import { readyTheme, sameColors } from "./ready-themes"
import { regenerate, setMode } from "./theme"
import { FolderTheme, folderThemes, styleOf, themePicture, withPictures } from "./theme-folders"
import { setWallpaper } from "./wallpaper"

const WALLPAPER = "wallpaper.current"
const STYLES = "css.styles"
const STYLE = "theme.style"
const EXTRA = [WALLPAPER, STYLES, "css.enabled", "workspaces"]
const NOT_LOOK = ["theme.saved", "theme.withWallpaper", "theme.applyToApps", "bar.specialWorkspaces", "lock.face", "lock.text", "lock.prompt", "lock.fingerprint", "lock.ownConfig"]

const isLook = (key: string) =>
    EXTRA.includes(key) || (/^(theme|bar|battery|batteryStrip|corners|sidebar|media|lock|ai\.look)\b/.test(key) && !NOT_LOOK.includes(key))

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))

export function currentLook(): Look {
    return Object.fromEntries([...options].filter(([k]) => isLook(k)).map(([k, o]) => [k, copy(o.peek())]))
}

/** Without everything that its options wouldn't take. Also reads themes that were saved by older versions. */
export function savedLook(t: SavedTheme): Look {
    const saved = t.look ?? Object.fromEntries(Object.entries(t.values ?? {}).map(([k, v]) => [`theme.${k}`, v]))
    // Older versions had no themes with a style.
    return checkedLook({ [STYLE]: "", ...saved })
}

function checkedLook(look: Look): Look {
    return Object.fromEntries(
        Object.entries(look).flatMap(([k, v]) => {
            const value = isLook(k) ? checkedValue(k, v) : undefined
            return value === undefined ? [] : [[k, value]]
        }),
    )
}

/**
 * The look of one of your themes. Without its files, pictures and styles stay as they are, and parts with a picture only have
 * their color.
 */
export function folderLook(theme: FolderTheme, useFiles: boolean): Look {
    const isNone = (picture: string) => picture === "" || picture === "wallpaper"
    const look = withPictures(theme.look, (p) => (isNone(p) ? p : ((useFiles && themePicture(theme, p)) || "")))
    for (const key of [WALLPAPER, "lock.picture"]) if (!look[key] && theme.look[key]) delete look[key]
    delete look[STYLES]
    delete look["css.enabled"]
    look[STYLE] = useFiles ? styleOf(theme) : ""
    return checkedLook(look)
}

/** Whether one of your themes is in use. Right after saving it, its pictures are still the ones that it was made of. */
export function isCurrentTheme(theme: FolderTheme) {
    const style = settings.theme.style()
    if (style.includes("/") && style !== styleOf(theme)) return false
    const plain = (key: string, value: unknown) => JSON.stringify(withPictures({ [key]: value }, (p) => (p.includes("/") ? "a picture" : p)))
    return Object.entries(theme.look).every(([k, v]) => {
        const value = [WALLPAPER, STYLES, STYLE].includes(k) || !options.has(k) ? undefined : checkedValue(k, v)
        return value === undefined || plain(k, options.get(k)!()) === plain(k, value)
    })
}

/** Whether the shell looks like this now. The wallpaper may differ. */
export const isCurrentLook = (look: Look) =>
    Object.entries(look).every(
        ([k, v]) => k === WALLPAPER || k === STYLES || !options.has(k) || JSON.stringify(options.get(k)!()) === JSON.stringify(v),
    )

function apply(look: Look) {
    for (const [key, value] of Object.entries(look)) {
        if (!isLook(key) || key === WALLPAPER) continue
        if (key === STYLES) {
            // Styles that were added since then stay in the list, switched off.
            const saved = value as { file: string; on: boolean }[]
            const now = settings.css.styles.peek()
            settings.css.styles.set([
                ...saved.filter((s) => now.some((n) => n.file === s.file)),
                ...now.filter((n) => !saved.some((s) => s.file === n.file)).map((n) => ({ ...n, on: false })),
            ])
        } else if (JSON.stringify(options.get(key)?.peek()) !== JSON.stringify(value)) options.get(key)?.set(copy(value))
    }
    setMode(settings.theme.mode.peek())
    const wallpaper = look[WALLPAPER] as string | undefined
    if (wallpaper && wallpaper !== settings.wallpaper.current.peek()) setWallpaper(wallpaper)
    regenerate()
}

/** Switches between dark and light. The wallpaper of a ready-made theme goes along. */
export function switchMode(mode: "dark" | "light") {
    const before = settings.theme.mode.peek()
    if (mode === before) return
    const { overrides, withWallpaper } = settings.theme
    const wallpaper = settings.wallpaper.current.peek()
    const theme = readyTheme(overrides.peek())
    const own = folderThemes.peek().find((t) => t.versions && themePicture(t, t.versions[before].wallpaper) === wallpaper)
    if (own?.versions && sameColors(overrides.peek(), own.versions[before].colors)) overrides.set(own.versions[mode].colors)
    setMode(mode)
    if (theme && withWallpaper.peek() && wallpaper === theme[before].wallpaper) setWallpaper(theme[mode].wallpaper)
    const other = own && themePicture(own, own.versions![mode].wallpaper)
    if (other) setWallpaper(other)
}

export const toggleMode = () => switchMode(settings.theme.mode.peek() === "dark" ? "light" : "dark")

/** What a theme can change besides the look */
type Rest = { styles: ReturnType<typeof settings.css.own.peek>; commands: ReturnType<typeof savedCommands.peek> }
const [undoStack, setUndoStack] = createState<{ name: string; before: Look; rest: Rest }[]>([])
/** Name of the theme that undo takes back, or "" */
export const undoName = undoStack((s) => s.at(-1)?.name ?? "")

const isOfItem = (place: string) => place.startsWith("item:")

function remember(name: string) {
    const rest = { styles: settings.css.own.peek(), commands: savedCommands.peek() }
    setUndoStack([...undoStack.peek(), { name, before: currentLook(), rest }].slice(-10))
}

export function applyLook(name: string, look: Look) {
    remember(name)
    apply(look)
}

/**
 * Only call this with files and commands that the user allowed. With `isRest`, its colors are already in use, and undo takes back
 * both at once. Returns whether it switched off styles of the user.
 */
export function applyTheme(theme: FolderTheme, use: { files: boolean; commands: boolean }, isRest = false) {
    if (use.files) loadThemeFonts(theme)
    if (!isRest) remember(theme.name)
    apply(folderLook(theme, use.files))
    if (use.commands) {
        const commands = Object.entries(theme.commands ?? {}).filter(([place]) => isOfItem(place))
        savedCommands.set({ ...savedCommands.peek(), ...Object.fromEntries(commands.map(([place, run]) => [place, { run }])) })
    }
    if (!use.files) return false
    // Last, so that there is no moment without any.
    const wereOn = switchStylesOff()
    if (theme.css.length) settings.css.enabled.set(true)
    return wereOn
}

export function undoLook() {
    const last = undoStack.peek().at(-1)
    if (!last) return false
    setUndoStack(undoStack.peek().slice(0, -1))
    apply(last.before)
    const { own } = settings.css
    const wasOn = (file: string) => last.rest.styles.find((s) => s.file === file)?.on
    own.set(own.peek().map((s) => ({ ...s, on: wasOn(s.file) ?? s.on })))
    const items = (all: Rest["commands"], wanted: boolean) => Object.entries(all).filter(([place]) => isOfItem(place) === wanted)
    const commands = Object.fromEntries([...items(savedCommands.peek(), false), ...items(last.rest.commands, true)])
    if (JSON.stringify(commands) !== JSON.stringify(savedCommands.peek())) savedCommands.set(commands)
    return true
}
