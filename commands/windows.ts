// Opening and closing windows.
import { closeAllPopups, closePopup, isPopup, openPopup, togglePopup } from "../shared/services/popups"
import { lock, toggleAi } from "../shared/services/windows"
import { Command, Commands } from "./types"

/** For commands that take the name of a popup. The AI chat isn't one, but opens the same way. */
const withPopup =
    (run: (name: string, arg?: string) => void): Command =>
    (name, arg) => {
        if (name === "ai") return toggleAi()
        if (!name || !isPopup(name)) return `unknown popup "${name}"`
        run(name, arg)
    }

export const windowCommands: Commands = {
    toggle: withPopup(togglePopup),
    open: withPopup(openPopup),
    close: withPopup(closePopup),
    "close-all": closeAllPopups,
    overview: (...query) => togglePopup("overview", query.join(" ") || undefined),
    launcher: () => togglePopup("overview", "search"),
    sidebar: (page) => togglePopup("sidebar", page),
    media: (arg) => togglePopup("media", arg),
    session: (arg) => togglePopup("session", arg),
    settings: (page) => togglePopup("settings", page),
    shortcuts: () => togglePopup("shortcuts"),
    ai: () => toggleAi(),
    lock: () => lock(),
}
