// List of notifications.
import { Gtk } from "ags/gtk4"
import AstalNotifd from "gi://AstalNotifd"
import { For } from "gnim"
import { plural } from "../../shared/lib/util"
import { clearAll, notifications } from "../../shared/services/desktop/notifications"
import { Icon } from "../../shared/ui/Icon"
import NotificationCard from "../../shared/ui/NotificationCard"

export function NotificationList() {
    const sorted = notifications((list) => [...list].sort((a, b) => b.time - a.time))
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8} vexpand>
            <box spacing={6}>
                <label class="section-label" label={notifications((n) => plural(n.length, "notification"))} hexpand halign={Gtk.Align.START} />
                <button class="pill-button" onClicked={clearAll} sensitive={notifications((n) => n.length > 0)}>
                    <box spacing={4}>
                        <Icon name="clear_all" size={16} />
                        <label label="Clear" />
                    </box>
                </button>
            </box>
            <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={6}>
                    <box
                        class="empty-state"
                        orientation={Gtk.Orientation.VERTICAL}
                        spacing={6}
                        vexpand
                        valign={Gtk.Align.CENTER}
                        visible={notifications((n) => n.length === 0)}
                    >
                        <Icon name="notifications_paused" size={48} class="dim" />
                        <label class="dim" label="All caught up" />
                    </box>
                    <For each={sorted}>
                        {(n: AstalNotifd.Notification) => <NotificationCard n={n} />}
                    </For>
                </box>
            </scrolledwindow>
        </box>
    )
}
