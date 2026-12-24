import app from "ags/gtk4/app"
import { Astal, Gtk } from "ags/gtk4"
import AstalNotifd from "gi://AstalNotifd"
import GLib from "gi://GLib"
import { For, createState } from "gnim"
import NotificationCard from "./NotificationCard"
import { popups } from "../../services/notifications"
import { settings } from "../../lib/settings"
import { focusedGdkMonitor, popupOpen } from "../../lib/popup"

function Animated({ n }: { n: AstalNotifd.Notification }) {
    const [shown, setShown] = createState(false)
    GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => (setShown(true), GLib.SOURCE_REMOVE))
    return (
        <revealer
            revealChild={shown}
            transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN}
            transitionDuration={220}
        >
            <NotificationCard n={n} popup timeout={settings.notifications.timeout.peek()} />
        </revealer>
    )
}

export default function NotificationPopups() {
    const { TOP, RIGHT } = Astal.WindowAnchor
    return (
        <window
            name="notification-popups"
            namespace="ags-notifications"
            class="notification-popups-window"
            application={app}
            visible={false}
            layer={Astal.Layer.OVERLAY}
            exclusivity={Astal.Exclusivity.NORMAL}
            keymode={Astal.Keymode.NONE}
            anchor={TOP | RIGHT}
            $={(win) => {
                const sync = () => {
                    // the sidebar already lists everything; don't stack popups on top of it
                    const show = popups.peek().length > 0 && !popupOpen("sidebar").peek()
                    if (show && !win.visible) {
                        const mon = focusedGdkMonitor()
                        if (mon) win.gdkmonitor = mon
                    }
                    win.visible = show
                    // GTK4 windows don't shrink on their own when children go away
                    if (show) win.set_default_size(-1, -1)
                }
                popups.subscribe(sync)
                popupOpen("sidebar").subscribe(sync)
            }}
        >
            <box class="notification-popups" orientation={Gtk.Orientation.VERTICAL} spacing={8}>
                <For each={popups} id={(n) => n.id}>
                    {(n) => <Animated n={n} />}
                </For>
            </box>
        </window>
    )
}
