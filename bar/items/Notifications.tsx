// Bell with the number of notifications.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { plural } from "../../shared/lib/util"
import { dnd, notifications } from "../../shared/services/desktop/notifications"
import { popupOpen, togglePopup } from "../../shared/services/popups"
import { itemOption } from "../../shared/settings/bar"
import { Icon } from "../../shared/ui/Icon"

export function Notifications() {
    const count = notifications((n) => n.length)
    return (
        <button
            class={popupOpen("sidebar")((o) => `bar-button bell ${o ? "active" : ""}`)}
            tooltipText={count((c) => (c ? plural(c, "notification") : "No notifications"))}
            onClicked={() => togglePopup("sidebar", "notifications")}
        >
            <overlay>
                <Icon
                    name={createComputed(() => (dnd() ? "notifications_off" : count() > 0 ? "notifications_unread" : "notifications"))}
                    size={20}
                />
                <label
                    $type="overlay"
                    class="badge"
                    halign={Gtk.Align.END}
                    valign={Gtk.Align.START}
                    visible={createComputed(() => count() > 0 && itemOption("notifications", "count", true)())}
                    label={count((c) => (c > 9 ? "9+" : String(c)))}
                />
            </overlay>
        </button>
    )
}
