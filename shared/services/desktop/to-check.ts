// Tells about things from ~/.config/ags-shell that wait for your OK in Customize > System.
import { createComputed } from "gnim"
import { allowed } from "../../lib/allowed"
import { foundLinks } from "../../lib/shared-folder"
import { settings } from "../../settings/options"
import { waiting } from "../../settings/store"
import { folderOfActive, waitsForOk } from "../look/active-theme"
import { titleOf } from "../look/custom-css"
import { notify } from "./notifications"
import { newShortcuts } from "./shared-shortcuts"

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
    themeToCheck.subscribe(() => {
        const name = nameNow()
        if (name && name !== before) notify("Your theme has changed", `The files of “${name}” aren't the ones that you allowed, so the styles of this theme are off. Open Customize > System to check the files.`)
        before = name
    })
    if (count.peek() || before) notify("Check your settings", "Something in your ags-shell folder needs your OK. Open Customize > System to see it.")
}
