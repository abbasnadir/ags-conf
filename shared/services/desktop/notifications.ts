// Notifications: the list, the popups on screen and do not disturb.
import AstalNotifd from "gi://AstalNotifd"
import { createBinding, createState } from "gnim"

const notifd = AstalNotifd.get_default()
export const notifications = createBinding(notifd, "notifications")
export const dnd = createBinding(notifd, "dontDisturb")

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

notifd.connect("resolved", (_, id) => hidePopup(id))

/** Remove from the popup stack only; it stays in the notification center. */
export function hidePopup(id: number) {
    setPopups((list) => list.filter((n) => n.id !== id))
}

export function setDnd(on: boolean) {
    notifd.dontDisturb = on
}

export function clearAll() {
    for (const n of notifd.get_notifications()) n.dismiss()
}

export function notify(summary: string, body = "", icon = "dialog-information-symbolic") {
    const n = new AstalNotifd.Notification({ summary, body, appName: "Shell", appIcon: icon })
    AstalNotifd.send_notification(n, null)
}
