// What the files of the lock screen share.
import { Gtk } from "ags/gtk4"
import Gtk4SessionLock from "gi://Gtk4SessionLock"
import { Accessor, createState } from "gnim"

/**
 * Who lets you in. The screen looks the same for all of them: the lock screen asks PAM (password.ts), the login screen
 * asks greetd (login/), and the preview lets everybody in.
 */
export type Door = {
    enter(password: string): void
    /** Text in the empty password field */
    prompt: Accessor<string>
    name: Accessor<string>
    /** Path of a picture, or "" */
    face: Accessor<string>
    /** Goes to the next or the last user, when there are more */
    switchUser?: (step: 1 | -1) => void
    /** The desktop to start, when there are more */
    session?: { label: Accessor<string>; next(): void }
}

export const [checking, setChecking] = createState(false)
export const [message, setMessage] = createState("")
export const [failCount, setFailCount] = createState(0)

/** The lock that is up right now */
export const session: { current: Gtk4SessionLock.Instance | null } = { current: null }
export const disposers: (() => void)[] = []
export const entries: Gtk.PasswordEntry[] = []

/** Empties the password field and shakes it. */
export function refuse(text: string) {
    setChecking(false)
    setFailCount(failCount.peek() + 1)
    setMessage(text)
    for (const e of entries) {
        e.text = ""
        e.grab_focus()
        e.add_css_class("shake")
        setTimeout(() => e.remove_css_class("shake"), 400)
    }
}

export const wrongPassword = () => refuse(failCount.peek() >= 2 ? "Wrong password — Caps Lock?" : "Wrong password")
