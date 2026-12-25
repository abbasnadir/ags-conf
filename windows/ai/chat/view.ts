// Which page of the chat is open, and putting the cursor in the text field.
import { Gtk } from "ags/gtk4"
import { createState } from "gnim"

export const [chatView, setChatView] = createState<"chat" | "history" | "settings">("chat")

let inputView: Gtk.TextView | null = null

/** The text field tells where it is, so other parts can put the cursor in it. */
export function setChatInput(view: Gtk.TextView) {
    inputView = view
}

export function focusChatInput() {
    inputView?.grab_focus()
}
