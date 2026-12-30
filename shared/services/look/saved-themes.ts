// A look is everything that decides how the shell looks. Themes are looks, and applying one can be undone.
import { createState } from "gnim"
import { settings } from "../../settings/options"
import { checkedValue, options } from "../../settings/store"
import { Look, SavedTheme, WorkspaceLook } from "../../settings/types"
import { readyTheme } from "./ready-themes"
import { regenerate, setMode } from "./theme"
import { setWallpaper } from "./wallpaper"

const WALLPAPER = "wallpaper.current"
const STYLES = "css.styles"
const WORKSPACES = "workspaces"
const EXTRA = [WALLPAPER, STYLES, "css.enabled", WORKSPACES]
const NOT_LOOK = ["theme.saved", "theme.withWallpaper", "theme.applyToApps", "bar.specialWorkspaces", "lock.face", "lock.text", "lock.prompt", "lock.fingerprint", "lock.ownConfig"]

const isLook = (key: string) =>
    EXTRA.includes(key) || (/^(theme|bar|battery|batteryStrip|corners|sidebar|media|lock|ai\.look)\b/.test(key) && !NOT_LOOK.includes(key))

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))

type Workspaces = Record<string, WorkspaceLook>

/** The shortcuts of workspaces are saved with their look, but aren't part of it. */
const withoutKeys = (all: Workspaces): Workspaces =>
    Object.fromEntries(
        Object.entries(all).flatMap(([ref, { key, moveKey, ...look }]) => (Object.values(look).some((v) => v !== undefined) ? [[ref, look]] : [])),
    )

function withOwnKeys(look: Workspaces): Workspaces {
    const own = settings.workspaces.peek()
    return Object.fromEntries(
        [...new Set([...Object.keys(look), ...Object.keys(own)])].map((ref) => {
            const { key, moveKey } = own[ref] ?? {}
            return [ref, { ...look[ref], ...(key && { key }), ...(moveKey && { moveKey }) }]
        }),
    )
}

const valueOf = (key: string, value: unknown) => (key === WORKSPACES ? withoutKeys(value as Workspaces) : value)

export function currentLook(): Look {
    return Object.fromEntries([...options].filter(([k]) => isLook(k)).map(([k, o]) => [k, copy(valueOf(k, o.peek()))]))
}

/** Without everything that its options wouldn't take. Also reads themes that were saved by older versions. */
export function savedLook(t: SavedTheme): Look {
    const look = t.look ?? Object.fromEntries(Object.entries(t.values ?? {}).map(([k, v]) => [`theme.${k}`, v]))
    return Object.fromEntries(
        Object.entries(look).flatMap(([k, v]) => {
            const value = isLook(k) ? checkedValue(k, v) : undefined
            return value === undefined ? [] : [[k, valueOf(k, value)]]
        }),
    )
}

/** Whether the shell looks like this now. The wallpaper may differ. */
export const isCurrentLook = (look: Look) =>
    Object.entries(look).every(
        ([k, v]) => k === WALLPAPER || k === STYLES || !options.has(k) || JSON.stringify(valueOf(k, options.get(k)!())) === JSON.stringify(v),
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
        } else if (key === WORKSPACES) settings.workspaces.set(withOwnKeys(copy(value) as Workspaces))
        else if (JSON.stringify(options.get(key)?.peek()) !== JSON.stringify(value)) options.get(key)?.set(copy(value))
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
    const theme = readyTheme(settings.theme.overrides.peek())
    setMode(mode)
    if (theme && settings.theme.withWallpaper.peek() && settings.wallpaper.current.peek() === theme[before].wallpaper) {
        setWallpaper(theme[mode].wallpaper)
    }
}

export const toggleMode = () => switchMode(settings.theme.mode.peek() === "dark" ? "light" : "dark")

const [undoStack, setUndoStack] = createState<{ name: string; before: Look }[]>([])
/** Name of the theme that undo takes back, or "" */
export const undoName = undoStack((s) => s.at(-1)?.name ?? "")

export function applyLook(name: string, look: Look) {
    setUndoStack([...undoStack.peek(), { name, before: currentLook() }].slice(-10))
    apply(look)
}

export function undoLook() {
    const last = undoStack.peek().at(-1)
    if (!last) return false
    setUndoStack(undoStack.peek().slice(0, -1))
    apply(last.before)
    return true
}
