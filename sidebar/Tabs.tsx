// Card that switches between notifications and calendar.
import { Gtk } from "ags/gtk4"
import { animated } from "../shared/settings/animations"
import { Icon } from "../shared/ui/Icon"
import CalendarTab from "./calendar/Calendar"
import { setTab, tab } from "./navigation"
import { NotificationList } from "./notifications/NotificationList"
import { setPerformanceExpanded } from "./performance/PerformanceCard"

/** Also folds the performance card, which leaves little room for the tabs. */
function openTab(id: "notifications" | "calendar") {
    setTab(id)
    setPerformanceExpanded(false)
}

export function Tabs() {
    return (
        <box class="card tabs-card" orientation={Gtk.Orientation.VERTICAL} spacing={8} vexpand>
            <box class="tab-bar" homogeneous>
                <button class={tab((t) => `tab ${t === "notifications" ? "active" : ""}`)} onClicked={() => openTab("notifications")}>
                    <box spacing={6} halign={Gtk.Align.CENTER}>
                        <Icon name="notifications" size={18} />
                        <label label="Notifications" />
                    </box>
                </button>
                <button class={tab((t) => `tab ${t === "calendar" ? "active" : ""}`)} onClicked={() => openTab("calendar")}>
                    <box spacing={6} halign={Gtk.Align.CENTER}>
                        <Icon name="calendar_month" size={18} />
                        <label label="Calendar" />
                    </box>
                </button>
            </box>
            <stack
                vexpand
                transitionType={Gtk.StackTransitionType.SLIDE_LEFT_RIGHT}
                transitionDuration={animated(180)}
                visibleChildName={tab}
            >
                <box $type="named" name="notifications" vexpand>
                    <NotificationList />
                </box>
                <box $type="named" name="calendar" vexpand>
                    <CalendarTab />
                </box>
            </stack>
        </box>
    )
}
