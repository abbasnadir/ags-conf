// A look is everything that decides how the shell looks. Themes are looks, and applying one can be undone.
import { createComputed, createState } from "gnim"
import { ColorOverrides } from "../../lib/color"
import { THEME_FOLDER } from "../../lib/pictures"
import { savedCommands } from "../../settings/commands"
import { settings } from "../../settings/options"
import { checkedValue, options } from "../../settings/store"
import { Look } from "../../settings/types"
import { loadThemeFonts, switchStylesOff } from "./custom-css"
import { readyTheme, sameColors } from "./ready-themes"
import { regenerate, setMode } from "./theme"
import { FolderTheme, folderThemes, styleOf, themePicture, withPictures } from "./theme-folders"
import { setWallpaper } from "./wallpaper"

const WALLPAPER = "wallpaper.current"
const STYLES = "css.styles"
const STYLE = "theme.style"
const EXTRA = [WALLPAPER, STYLES, "css.enabled", "workspaces"]
const NOT_LOOK = ["theme.selected", "theme.withWallpaper", "theme.applyToApps", "bar.specialWorkspaces", "lock.face", "lock.text", "lock.prompt", "lock.fingerprint", "lock.ownConfig"]

const isLook = (key: string) =>
    EXTRA.includes(key) || (/^(theme|bar|battery|batteryStrip|corners|sidebar|media|lock|ai\.look)\b/.test(key) && !NOT_LOOK.includes(key))

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))

export function currentLook(): Look {
    return Object.fromEntries([...options].filter(([k]) => isLook(k)).map(([k, o]) => [k, copy(o.peek())]))
}

/** Without everything that its options wouldn't take */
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

/** The names of ready-made themes are what theme.selected says for them. This is the one with the colors of the wallpaper. */
export const FROM_WALLPAPER = "From wallpaper"
export const selectedName = (theme: { name: string }) => `${THEME_FOLDER}/${theme.name}`

/**
 * What theme.selected would say for the theme that is in use, "" for none. A saved theme can have the same colors as the one that
 * it was made of, so the one that you picked counts. Without one, the style decides.
 */
export const themeInUse = createComputed(() => {
    const { source, overrides, style, selected } = settings.theme
    const [colors, isPicked] = [overrides(), source() === "color"]
    const fits = ({ look, versions }: FolderTheme) =>
        look["theme.source"] === source() &&
        [look["theme.overrides"] ?? {}, versions?.dark.colors, versions?.light.colors].some((c) => c && sameColors(c as ColorOverrides, colors))
    const ready = isPicked ? readyTheme(colors) : undefined
    const isPlain = !isPicked && !Object.keys(colors).length
    const usual = ready?.name ?? (isPlain ? FROM_WALLPAPER : "")
    const own = folderThemes().filter(fits)

    const picked = own.find((t) => selectedName(t) === selected())
    if (picked && (!style().includes("/") || style() === styleOf(picked))) return selected()
    const styled = own.find((t) => styleOf(t) && styleOf(t) === style())
    if (styled) return selectedName(styled)
    return style() === (ready?.style ?? "") ? usual : ""
})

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
type Rest = { styles: ReturnType<typeof settings.css.own.peek>; commands: ReturnType<typeof savedCommands.peek>; selected: string }
const [undoStack, setUndoStack] = createState<{ name: string; before: Look; rest: Rest }[]>([])
/** Name of the theme that undo takes back, or "" */
export const undoName = undoStack((s) => s.at(-1)?.name ?? "")

const isOfItem = (place: string) => place.startsWith("item:")

function remember(name: string) {
    const rest = { styles: settings.css.own.peek(), commands: savedCommands.peek(), selected: settings.theme.selected.peek() }
    setUndoStack([...undoStack.peek(), { name, before: currentLook(), rest }].slice(-10))
}

/** `selected` is only for a whole theme, and what theme.selected says then. */
export function applyLook(name: string, look: Look, selected?: string) {
    remember(name)
    if (selected) settings.theme.selected.set(selected)
    apply(look)
}

/**
 * Only call this with files and commands that the user allowed. With `isRest`, its colors are already in use, and undo takes back
 * both at once. Returns whether it switched off styles of the user.
 */
export function applyTheme(theme: FolderTheme, use: { files: boolean; commands: boolean }, isRest = false) {
    if (use.files) loadThemeFonts(theme)
    if (!isRest) remember(theme.name)
    settings.theme.selected.set(selectedName(theme))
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
    settings.theme.selected.set(last.rest.selected)
    apply(last.before)
    const { own } = settings.css
    const wasOn = (file: string) => last.rest.styles.find((s) => s.file === file)?.on
    own.set(own.peek().map((s) => ({ ...s, on: wasOn(s.file) ?? s.on })))
    const items = (all: Rest["commands"], wanted: boolean) => Object.entries(all).filter(([place]) => isOfItem(place) === wanted)
    const commands = Object.fromEntries([...items(savedCommands.peek(), false), ...items(last.rest.commands, true)])
    if (JSON.stringify(commands) !== JSON.stringify(savedCommands.peek())) savedCommands.set(commands)
    return true
}
