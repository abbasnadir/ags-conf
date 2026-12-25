// One notification, used by the popups and by the sidebar.
import { createPoll } from "ags/time"
import { Gtk } from "ags/gtk4"
import AstalNotifd from "gi://AstalNotifd"
import Pango from "gi://Pango"
import GLib from "gi://GLib"
import { createState, onCleanup } from "gnim"
import { findIcon, gicon } from "../lib/app-icons"
import { localPath, pictureStyle } from "../lib/image"
import { relativeTime } from "../lib/util"
import { shortTime } from "../settings/clock"
import { expirePopup, hidePopup, popupsHeld } from "../services/desktop/notifications"
import { Icon } from "./Icon"

/** Milliseconds a popup stays at least after the mouse leaves */
const AFTER_HOVER = 1500
/** Milliseconds after which a press counts as holding it, not as a click */
const HOLD = 400

const minute = createPoll(0, 30_000, () => Date.now())

function urgencyClass(n: AstalNotifd.Notification) {
    switch (n.urgency) {
        case AstalNotifd.Urgency.CRITICAL:
            return "critical"
        case AstalNotifd.Urgency.LOW:
            return "low"
        default:
            return "normal"
    }
}

function AppIcon({ n }: { n: AstalNotifd.Notification }) {
    const icon = findIcon(n.appIcon) ?? findIcon(n.desktopEntry) ?? findIcon(n.appName)
    if (icon) return <image class="notif-app-icon" gicon={gicon(icon)} pixelSize={18} />
    return <Icon name="notifications" size={18} class="notif-app-icon" />
}

/** Bodies are "simple markup"; fall back to plain text if Pango rejects it. */
function safeMarkup(body: string) {
    try {
        Pango.parse_markup(body, -1, "\0")
        return body
    } catch {
        return GLib.markup_escape_text(body, -1)
    }
}

type Props = {
    n: AstalNotifd.Notification
    /** popup mode: auto-hide after a timeout (paused on hover) and show a progress bar */
    popup?: boolean
    timeout?: number
}

export default function NotificationCard({ n, popup = false, timeout = 6000 }: Props) {
    const [progress, setProgress] = createState(1)
    const expire = n.expireTimeout > 0 ? n.expireTimeout : timeout
    const sticky = n.urgency === AstalNotifd.Urgency.CRITICAL || n.resident

    if (popup && !sticky) {
        let remaining = expire
        const step = 50
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, step, () => {
            if (popupsHeld.peek()) remaining = Math.max(remaining, Math.min(expire, AFTER_HOVER))
            else remaining -= step
            setProgress(Math.max(0, remaining / expire))
            if (remaining <= 0) {
                expirePopup(n)
                return GLib.SOURCE_REMOVE
            }
            return GLib.SOURCE_CONTINUE
        })
        onCleanup(() => GLib.source_remove(id))
    }

    const image = pictureStyle(localPath(n.image))
    const actions = n.actions.filter((a) => a.id !== "default")

    return (
        <box
            class={`notification ${urgencyClass(n)} ${popup ? "popup" : ""}`}
            orientation={Gtk.Orientation.VERTICAL}
            widthRequest={popup ? 380 : -1}
            $={(self) => {
                // click the body to trigger the default action (usually: focus the app)
                const click = new Gtk.GestureClick({ button: 1 })
                let pressedAt = 0
                click.connect("pressed", () => (pressedAt = Date.now()))
                click.connect("released", () => {
                    if (Date.now() - pressedAt > HOLD) return
                    if (n.actions.some((a) => a.id === "default")) n.invoke("default")
                    if (popup) hidePopup(n.id)
                })
                self.add_controller(click)
            }}
        >
            <box class="notif-header" spacing={8}>
                <AppIcon n={n} />
                <label class="notif-app" label={n.appName || "Notification"} halign={Gtk.Align.START} hexpand ellipsize={3} />
                <label class="notif-time" label={minute(() => relativeTime(n.time, shortTime()))} />
                <button class="notif-close" tooltipText="Dismiss" onClicked={() => n.dismiss()}>
                    <Icon name="close" size={16} />
                </button>
            </box>
            <box class="notif-content" spacing={12}>
                {image && <box class="notif-image" valign={Gtk.Align.START} css={image} />}
                <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                    <label
                        class="notif-summary"
                        label={n.summary}
                        halign={Gtk.Align.START}
                        xalign={0}
                        wrap
                        wrapMode={2}
                        maxWidthChars={40}
                        useMarkup={false}
                    />
                    {n.body !== "" && (
                        <label
                            class="notif-body"
                            label={safeMarkup(n.body)}
                            useMarkup
                            halign={Gtk.Align.START}
                            xalign={0}
                            wrap
                            wrapMode={2}
                            maxWidthChars={44}
                            lines={popup ? 4 : 8}
                            ellipsize={3}
                        />
                    )}
                </box>
            </box>
            {actions.length > 0 && (
                <box class="notif-actions" spacing={6} homogeneous>
                    {actions.map((a) => (
                        <button
                            class="notif-action"
                            onClicked={() => {
                                n.invoke(a.id)
                                if (popup) hidePopup(n.id)
                            }}
                        >
                            <label label={a.label} ellipsize={3} />
                        </button>
                    ))}
                </box>
            )}
            {popup && !sticky && (
                <levelbar class="notif-progress" value={progress} minValue={0} maxValue={1} />
            )}
        </box>
    )
}
