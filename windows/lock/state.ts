// What the files of the lock screen share.
import { Gtk } from "ags/gtk4"
import Gtk4SessionLock from "gi://Gtk4SessionLock"
import { createState } from "gnim"

export const [checking, setChecking] = createState(false)
export const [message, setMessage] = createState("")
export const [failCount, setFailCount] = createState(0)

/** The lock that is up right now */
export const session: { current: Gtk4SessionLock.Instance | null } = { current: null }
export const disposers: (() => void)[] = []
export const entries: Gtk.PasswordEntry[] = []
