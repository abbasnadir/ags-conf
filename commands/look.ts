// Theme, wallpaper, custom CSS and screenshots.
import { screenshot } from "../shared/services/desktop/screenshot"
import { refreshLoginState } from "../shared/services/look/login-look"
import { addTheme } from "../shared/services/windows"
import { setMode, toggleMode } from "../shared/services/look/theme"
import { undoLook, useRest, withoutStyles } from "../shared/services/look/themes/theme-in-use"
import { randomWallpaper, setWallpaper } from "../shared/services/look/wallpaper"
import { togglePopup } from "../shared/services/popups"
import { settings } from "../shared/settings/options"
import { Commands } from "./types"

export const lookCommands: Commands = {
    /** From system/login/setup.sh, after it has installed the login screen */
    "login-look": () => void refreshLoginState(),
    theme(mode, file) {
        if (mode === "add") return file ? addTheme(file) : "which file?"
        if (mode === "undo") return undoLook() ? "ok" : "nothing to undo"
        if (mode === "dark" || mode === "light") setMode(mode)
        else toggleMode()
    },
    wallpaper(path) {
        if (path === "random") randomWallpaper()
        else if (path) setWallpaper(path)
        else togglePopup("wallpaper")
    },
    css(state) {
        settings.css.enabled.set(state !== "off")
        if (state === "off") withoutStyles()
        else useRest(false)
    },
    screenshot: (area) => void screenshot(area === "screen" ? "screen" : "region"),
}
