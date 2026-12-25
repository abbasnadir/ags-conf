// Theme, wallpaper, custom CSS and screenshots.
import { screenshot } from "../shared/services/desktop/screenshot"
import { undoLook } from "../shared/services/look/saved-themes"
import { setMode, toggleMode } from "../shared/services/look/theme"
import { randomWallpaper, setWallpaper } from "../shared/services/look/wallpaper"
import { togglePopup } from "../shared/services/popups"
import { settings } from "../shared/settings/options"
import { Commands } from "./types"

export const lookCommands: Commands = {
    theme(mode) {
        if (mode === "undo") return undoLook() ? "ok" : "nothing to undo"
        if (mode === "dark" || mode === "light") setMode(mode)
        else toggleMode()
    },
    wallpaper(path) {
        if (path === "random") randomWallpaper()
        else if (path) setWallpaper(path)
        else togglePopup("wallpaper")
    },
    css: (state) => settings.css.enabled.set(state !== "off"),
    screenshot: (area) => void screenshot(area === "screen" ? "screen" : "region"),
}
