// Opening and closing popups by name. The window itself is shared/ui/Popup.tsx.
import app from "ags/gtk4/app"
import { Astal, Gdk } from "ags/gtk4"
import GLib from "gi://GLib"
import { Setter, Accessor, createState } from "gnim"
import { focusedMonitorName } from "../lib/hyprland"

interface Entry {
    win: Astal.Window
    setRevealed: Setter<boolean>
    open: Accessor<boolean>
    setOpen: Setter<boolean>
    duration: Accessor<number>
    exclusive: boolean
    hideId: number | null
    /** what it was opened with */
    arg?: string
    onOpen?: (arg?: string) => void
    onClose?: () => void
}

export const registry = new Map<string, Entry>()
const openStates = new Map<string, [Accessor<boolean>, Setter<boolean>]>()

export function stateFor(name: string) {
    let s = openStates.get(name)
    if (!s) {
        s = createState(false)
        openStates.set(name, s)
    }
    return s
}

/** Reactive "is this popup open" flag, handy for highlighting bar buttons. */
export function popupOpen(name: string): Accessor<boolean> {
    return stateFor(name)[0]
}

/** Runs `fn` when the popup opens and every few seconds until it closes. Returns a function to stop it. */
export function whileOpen(name: string, seconds: number, fn: () => void) {
    const open = popupOpen(name)
    let id: number | null = null
    const stop = () => {
        if (id !== null) GLib.source_remove(id)
        id = null
    }
    const sync = () => {
        stop()
        if (!open.peek()) return
        fn()
        id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => (fn(), GLib.SOURCE_CONTINUE))
    }
    const unsubscribe = open.subscribe(sync)
    sync()
    return () => {
        unsubscribe()
        stop()
    }
}

function gdkMonitorFor(connector: string): Gdk.Monitor | undefined {
    return app.get_monitors().find((m) => m.get_connector() === connector)
}

export function focusedGdkMonitor() {
    return gdkMonitorFor(focusedMonitorName()) ?? app.get_monitors()[0]
}

export function openPopup(name: string, arg?: string) {
    const p = registry.get(name)
    if (!p) return console.warn(`popup "${name}" is not registered`)

    const mon = focusedGdkMonitor()
    if (!mon) return
    if (!p.win.visible) p.win.gdkmonitor = mon

    if (p.exclusive) {
        for (const [other, entry] of registry) {
            if (other !== name && entry.exclusive && entry.open.peek()) closePopup(other)
        }
    }

    if (p.hideId !== null) {
        GLib.source_remove(p.hideId)
        p.hideId = null
    }

    p.arg = arg
    p.setOpen(true)
    p.win.visible = true
    p.onOpen?.(arg)
    GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
        if (p.open.peek()) p.setRevealed(true)
        return GLib.SOURCE_REMOVE
    })
}

export function closePopup(name: string) {
    const p = registry.get(name)
    if (!p || !p.open.peek()) return
    p.setOpen(false)
    p.setRevealed(false)
    p.onClose?.()
    if (p.hideId !== null) GLib.source_remove(p.hideId)
    p.hideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, p.duration.peek() + 20, () => {
        p.hideId = null
        p.win.visible = false
        return GLib.SOURCE_REMOVE
    })
}

/** Closes an open popup, unless `arg` asks for another part of it. */
export function togglePopup(name: string, arg?: string) {
    const p = registry.get(name)
    if (!p) return
    if (p.open.peek() && (!arg || arg === p.arg)) closePopup(name)
    else openPopup(name, arg)
}

export function closeAllPopups() {
    for (const name of registry.keys()) closePopup(name)
}

export function isPopup(name: string) {
    return registry.has(name)
}
