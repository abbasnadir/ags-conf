// Tells about things from ~/.config/ags-shell that wait for your OK in Customize > System.
import { createComputed } from "gnim"
import { allowed } from "../../lib/files/allowed"
import { foundLinks } from "../../lib/files/shared-folder"
import { debounce } from "../../lib/util"
import { settings } from "../../settings/options"
import { waiting } from "../../settings/store"
import { folderOfActive, waitsForOk } from "../look/themes/active-theme"
import { titleOf } from "../look/css/custom-css"
import { notify } from "./notifications"
import { newShortcuts } from "./shortcuts/shared-shortcuts"

const count = createComputed(
    () => Object.keys(foundLinks()).length + Object.keys(waiting()).length + (newShortcuts() ? 1 : 0),
)

/** The theme that is in use, when you didn't allow it as it is now */
export const themeToCheck = createComputed(() => {
    allowed()
    const theme = folderOfActive()
    return theme && !settings.theme.plain() && waitsForOk(theme) ? theme : null
})

export function initToCheck() {
    const nameNow = () => {
        const theme = themeToCheck.peek()
        return theme && titleOf(theme)
    }
    let before = nameNow()
    // Picking a theme changes several settings, one after the other.
    const check = debounce(100, () => {
        const name = nameNow()
        if (name && name !== before) notify("Your theme has changed", `The files of “${name}” aren't the ones that you allowed, so the styles of this theme are off. Open Customize > System to check the files.`)
        before = name
    })
    themeToCheck.subscribe(check)
    if (count.peek() || before) notify("Check your settings", "Something in your ags-shell folder needs your OK. Open Customize > System to see it.")
}
