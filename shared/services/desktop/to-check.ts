// Tells about things from ~/.config/ags-shell that wait for your OK in Customize > System.
import { createComputed } from "gnim"
import { foundLinks } from "../../lib/shared-folder"
import { foundCommands } from "../../settings/commands"
import { waiting } from "../../settings/store"
import { foundChats } from "./ai/history"
import { notify } from "./notifications"
import { newShortcuts } from "./shared-shortcuts"

const count = createComputed(
    () => Object.keys(foundLinks()).length + Object.keys(waiting()).length + foundCommands().length + (foundChats() ? 1 : 0) + (newShortcuts() ? 1 : 0),
)

export function initToCheck() {
    if (count.peek()) notify("Check your settings", "Something in your ags-shell folder needs your OK. Open Customize > System to see it.")
}
