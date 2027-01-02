// Gives the login screen a copy of what it needs to look like the lock screen. It runs before anybody is logged in,
// as another user who can't read your files. See system/login/setup.sh, which makes the folder.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { copyWithoutNotes } from "../../lib/pictures/clean-picture"
import { hstate, json } from "../../lib/hyprland"
import { isPicture } from "../../lib/pictures/image"
import { CACHE_DIR, debounce, exists, HOME, isWritable, SAFE_MODE, sh, writeText } from "../../lib/util"
import { settings } from "../../settings/options"
import { options } from "../../settings/store"
import { palette } from "./palette"
import { shownOverrides } from "./theme"
import { themeFontFiles } from "./themes/theme-fonts"

export const LOGIN_SETUP = `${SRC}/system/login/setup.sh`
const FOLDER = "/var/lib/ags-login/look"
const inUse = () => !SAFE_MODE && isWritable(FOLDER)

/** `restart` is when greetd has to start again before it can show the login screen */
type LoginState = "missing" | "off" | "on" | "old" | "restart"
const [loginState, setLoginState] = createState<LoginState>("off")
export { loginState }
export async function refreshLoginState() {
    const state = (await sh([LOGIN_SETUP, "status"])).trim() as LoginState
    if (["missing", "off", "on", "old", "restart"].includes(state)) setLoginState(state)
    writeLook()
}

/** Nothing else leaves your folder, because everybody on this PC can read the copy. */
const COPIED = /^(lock\.|theme\.(mode|source|seed|scheme|overrides|roundness|font|fontScale|fontWeight|fontItalic)$|animations\.speed$)/

/** Selects a desktop for the next login. The login screen can't be written to in any other way. */
export const chooseDesktop = (desktop: string) =>
    void writeText(`${FOLDER}/next.json`, JSON.stringify({ user: GLib.get_user_name(), desktop, time: Date.now() }))

/** Copies a file so that others can read it. */
const copy = (from: string, to: string) => sh(["install", "-Dm644", "--", from, to])

/** Fonts that only you have installed, or that came with a theme */
async function copyFonts(names: string[]) {
    const copies = new Set<string>()
    const copyFont = (path: string) => {
        copies.add(GLib.path_get_basename(path))
        return copy(path, `${FOLDER}/fonts/${GLib.path_get_basename(path)}`)
    }
    for (const name of names) {
        const file = (await sh(["fc-match", "-f", "%{file}", "--", name])).trim()
        // Everybody on this PC can read the copy, so never anything else.
        for (const path of await themeFontFiles(name)) await copyFont(path)
        if (file.startsWith(`${HOME}/`) && /\.(ttf|otf|ttc|otc|woff2?|pf[ab]|pcf(\.gz)?|bdf)$/i.test(file)) await copyFont(file)
    }
    // Those from before
    if (!exists(`${FOLDER}/fonts`)) return
    for (const info of Gio.File.new_for_path(`${FOLDER}/fonts`).enumerate_children("standard::name", 0, null)) {
        if (!copies.has(info.get_name())) GLib.unlink(`${FOLDER}/fonts/${info.get_name()}`)
    }
}

/** Keyboard and screens for system/login/hyprland.lua, one per line. */
async function hyprlandLines() {
    const lines: string[] = []
    for (const key of ["kb_layout", "kb_variant", "kb_model", "kb_options"]) {
        const value = (await json<{ str?: string }>(`getoption input:${key}`))?.str
        if (value && value !== "[[EMPTY]]") lines.push(`${key}=${value}`)
    }
    for (const m of hstate.peek().monitors) lines.push(`monitor=${m.name} ${m.scale} ${m.transform}`)
    return lines
}

/** Which graphics card to use, on PCs with two */
const ENV = ["AQ_DRM_DEVICES", "__EGL_VENDOR_LIBRARY_FILENAMES", "VK_ICD_FILENAMES", "GSK_RENDERER"]

const writeLook = debounce(1500, async () => {
    if (!inUse()) return
    const values = Object.fromEntries([...options].filter(([key]) => COPIED.test(key)).map(([key, o]) => [key, o.peek()]))
    const chosen = settings.lock.picture.peek()
    const picture = chosen === "wallpaper" ? settings.wallpaper.current.peek() : chosen
    if (isPicture(picture)) await copyWithoutNotes(picture, `${FOLDER}/picture`)
    else GLib.unlink(`${FOLDER}/picture`)
    values["lock.picture"] = isPicture(picture) ? `${FOLDER}/picture` : ""

    const face = [settings.lock.face.peek(), `${HOME}/.face`].find(isPicture)
    const faceCopy = `${FOLDER}/faces/${GLib.get_user_name()}`
    if (face) await copyWithoutNotes(face, faceCopy)
    else GLib.unlink(faceCopy)
    delete values["lock.face"]
    // The colors for dark and light belong together in the ready-made themes, which it can't read.
    values["theme.overrides"] = shownOverrides.peek()

    // Its own colors are enough, it shouldn't write those of other programs.
    values["theme.applyToApps"] = false
    values["bar.items"] = { clock: settings.bar.items.peek().clock ?? {} }
    await sh(["mkdir", "-p", `${FOLDER}/ags-shell`])
    writeText(`${FOLDER}/ags-shell/settings.json`, JSON.stringify(values, null, 2))
    await copy(`${CACHE_DIR}/palette.json`, `${FOLDER}/palette.json`)
    await copyFonts([settings.lock.clockFont.peek(), settings.theme.font.peek(), "Google Sans Flex", "Material Symbols Rounded"].filter(Boolean))
    writeText(`${FOLDER}/hyprland`, (await hyprlandLines()).join("\n") + "\n")
    writeText(`${FOLDER}/env`, ENV.flatMap((name) => (GLib.getenv(name) ? [`${name}=${GLib.getenv(name)}`] : [])).join("\n") + "\n")
    await sh(["chmod", "-R", "a+rX", FOLDER])
})

export function initLoginLook() {
    for (const [key, option] of options) if (COPIED.test(key) || key === "bar.items" || key === "wallpaper.current") option.get.subscribe(writeLook)
    palette.subscribe(writeLook)
    writeLook()
}
