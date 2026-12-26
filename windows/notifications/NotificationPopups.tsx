// New notifications at an edge of the screen.
import app from "ags/gtk4/app"
import { Gtk, Astal } from "ags/gtk4"
import AstalNotifd from "gi://AstalNotifd"
import GLib from "gi://GLib"
import { createState, For } from "gnim"
import { holdPopups, popups } from "../../shared/services/desktop/notifications"
import { focusedGdkMonitor, popupOpen } from "../../shared/services/popups"
import { animated } from "../../shared/settings/animations"
import { settings } from "../../shared/settings/options"
import NotificationCard from "../../shared/ui/NotificationCard"

function Animated({ n }: { n: AstalNotifd.Notification }) {
    const [shown, setShown] = createState(false)
    GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => (setShown(true), GLib.SOURCE_REMOVE))
    return (
        <revealer
            revealChild={shown}
            transitionType={
                settings.notifications.position.peek().startsWith("bottom")
                    ? Gtk.RevealerTransitionType.SLIDE_UP
                    : Gtk.RevealerTransitionType.SLIDE_DOWN
            }
            transitionDuration={animated(220)}
        >
            <NotificationCard n={n} popup timeout={settings.notifications.timeout.peek()} />
        </revealer>
    )
}

export default function NotificationPopups() {
    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
    const anchor = settings.notifications.position.get(
        (p) =>
            (p.startsWith("bottom") ? BOTTOM : TOP) | (p.endsWith("left") ? LEFT : p.endsWith("right") ? RIGHT : Astal.WindowAnchor.NONE),
    )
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
            anchor={anchor}
            $={(win) => {
                const sync = () => {
                    // the sidebar already lists everything; don't stack popups on top of it
                    const mon = focusedGdkMonitor()
                    const show = !!mon && popups.peek().length > 0 && !popupOpen("sidebar").peek()
                    if (show && !win.visible) win.gdkmonitor = mon
                    win.visible = show
                    if (!show) holdPopups(false)
                    // GTK4 windows don't shrink on their own when children go away
                    if (show) win.set_default_size(-1, -1)
                }
                popups.subscribe(sync)
                popupOpen("sidebar").subscribe(sync)
            }}
        >
            <box
                class="notification-popups"
                orientation={Gtk.Orientation.VERTICAL}
                spacing={8}
                $={(self) => {
                    const motion = new Gtk.EventControllerMotion()
                    motion.connect("enter", () => holdPopups(true))
                    motion.connect("leave", () => holdPopups(false))
                    self.add_controller(motion)
                }}
            >
                <For each={popups}>
                    {(n) => <Animated n={n} />}
                </For>
            </box>
        </window>
    )
}
