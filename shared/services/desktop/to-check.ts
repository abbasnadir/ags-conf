// Tells about things from ~/.config/ags-shell that wait for your OK in Customize > System.
import { createComputed } from "gnim"
import { allowed } from "../../lib/allowed"
import { foundLinks } from "../../lib/shared-folder"
import { foundCommands } from "../../settings/commands"
import { settings } from "../../settings/options"
import { waiting } from "../../settings/store"
import { folderThemes, isAllowed, themeOfStyle } from "../look/theme-folders"
import { foundChats } from "./ai/history"
import { notify } from "./notifications"
import { newShortcuts } from "./shared-shortcuts"

const count = createComputed(
    () => Object.keys(foundLinks()).length + Object.keys(waiting()).length + foundCommands().length + (foundChats() ? 1 : 0) + (newShortcuts() ? 1 : 0),
)

/** The theme that is in use, when you didn't allow it as it is now */
export const themeToCheck = createComputed(() => {
    folderThemes()
    allowed()
    const theme = themeOfStyle(settings.theme.style())
    return theme && !isAllowed(theme) ? theme : null
})

export function initToCheck() {
    let before = themeToCheck.peek()?.name
    themeToCheck.subscribe(() => {
        const name = themeToCheck.peek()?.name
        if (name && name !== before) notify("Your theme has changed", `The files of “${name}” aren't the ones that you allowed, so the styles of this theme are off. Open Customize > System to check the files.`)
        before = name
    })
    if (count.peek() || before) notify("Check your settings", "Something in your ags-shell folder needs your OK. Open Customize > System to see it.")
}
