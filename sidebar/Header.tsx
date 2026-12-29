// Greeting, uptime and the buttons at the top.
import { Gtk } from "ags/gtk4"
import { firstName } from "../shared/lib/util"
import { colorPicker, screenshot } from "../shared/services/desktop/screenshot"
import { uptime } from "../shared/services/desktop/uptime"
import { closePopup, openPopup } from "../shared/services/popups"
import { canLock } from "../shared/services/power/can-lock"
import { lock, showAi } from "../shared/services/windows"
import { settings } from "../shared/settings/options"
import { BUTTONS } from "../shared/settings/sidebar-parts"
import { Icon } from "../shared/ui/Icon"
import { Arranged } from "./Arranged"

function HeaderButton({ id, onClicked }: { id: string; onClicked: () => void }) {
    const { label, icon } = BUTTONS.find((b) => b.id === id)!
    return (
        <button class="icon-button" tooltipText={label} visible={id === "lock" ? canLock : true} onClicked={onClicked}>
            <Icon name={icon} size={20} />
        </button>
    )
}

const BUTTON_ACTIONS: Record<string, () => void> = {
    screenshot: () => (closePopup("sidebar"), screenshot()),
    picker: () => (closePopup("sidebar"), colorPicker()),
    wallpaper: () => openPopup("wallpaper"),
    ai: () => (closePopup("sidebar"), showAi()),
    lock: () => (closePopup("sidebar"), lock()),
    settings: () => openPopup("settings"),
    power: () => openPopup("session"),
}

export function Header() {
    const buttons = Object.fromEntries(
        Object.entries(BUTTON_ACTIONS).map(([id, run]) => [id, () => (<HeaderButton id={id} onClicked={run} />) as JSX.Element]),
    )
    return (
        <box class="sidebar-header" spacing={6}>
            <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                <label class="sidebar-greeting" label={`Hi, ${firstName()}`} halign={Gtk.Align.START} />
                <label class="sidebar-uptime" label={uptime((u) => `Up ${u}`)} halign={Gtk.Align.START} />
            </box>
            <Arranged option={settings.sidebar.buttons} parts={buttons} />
        </box>
    )
}
