// Notifications: the list, the popups on screen and do not disturb.
import AstalNotifd from "gi://AstalNotifd"
import GLib from "gi://GLib"
import { createBinding, createState } from "gnim"

const notifd = AstalNotifd.get_default()
export const notifications = createBinding(notifd, "notifications")
export const dnd = createBinding(notifd, "dontDisturb")

// Popups count down by themselves, so that they can wait while the mouse is over them.
notifd.ignoreTimeout = true

const [popups, setPopups] = createState<AstalNotifd.Notification[]>([])
export { popups }

notifd.connect("notified", (_, id, replaced) => {
    const n = notifd.get_notification(id)
    if (!n) return
    if (notifd.dontDisturb && n.urgency !== AstalNotifd.Urgency.CRITICAL) return
    setPopups((list) =>
        replaced && list.some((x) => x.id === id)
            ? list.map((x) => (x.id === id ? n : x))
            : [n, ...list.filter((x) => x.id !== id)].slice(0, 5),
    )
})

/** Whether the mouse is over the popups. None of them goes away until it leaves. */
const [popupsHeld, setPopupsHeld] = createState(false)
export { popupsHeld }
/** Closed by their app in the meantime */
const closedWhileHeld = new Set<number>()

export function holdPopups(held: boolean) {
    setPopupsHeld(held)
    if (held) return
    const closed = [...closedWhileHeld]
    closedWhileHeld.clear()
    closed.forEach(hidePopup)
}

notifd.connect("resolved", (_, id, reason) => {
    if (popupsHeld.peek() && reason !== AstalNotifd.ClosedReason.DISMISSED_BY_USER) closedWhileHeld.add(id)
    else hidePopup(id)
})

/** Remove from the popup stack only; it stays in the notification center. */
export function hidePopup(id: number) {
    setPopups((list) => list.filter((n) => n.id !== id))
}

/** When the time of a popup is up. Most stay in the sidebar, except when the app wants them gone. */
export function expirePopup(n: AstalNotifd.Notification) {
    hidePopup(n.id)
    if (n.expireTimeout > 0 || n.transient) n.expire()
}

export function setDnd(on: boolean) {
    notifd.dontDisturb = on
}

export function clearAll() {
    for (const n of notifd.get_notifications()) n.dismiss()
}

export function notify(summary: string, body = "", icon = "dialog-information-symbolic") {
    // Bodies can have tags, and names of files and networks shouldn't be read as some.
    const n = new AstalNotifd.Notification({ summary, body: GLib.markup_escape_text(body, -1), appName: "Shell", appIcon: icon })
    AstalNotifd.send_notification(n, null)
}
