// Calendar tab: the month and its tasks.
import { Gtk } from "ags/gtk4"
import { Month } from "./Month"
import { Tasks } from "./Tasks"

export default function CalendarTab() {
    return (
        <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                <Month />
                <Tasks />
            </box>
        </scrolledwindow>
    )
}
