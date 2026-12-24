import { Gtk } from "ags/gtk4"
import { Popup, closePopup } from "../../lib/popup"
import { Icon } from "../../lib/icons"
import { sh, which } from "../../lib/util"
import { dsp } from "../../lib/hypr"
import { lock } from "../lock/Lock"

type Action = {
    id: string
    label: string
    icon: string
    run: () => void
    danger?: boolean
}

const actions: Action[] = [
    { id: "lock", label: "Lock", icon: "lock", run: () => lock() },
    {
        id: "suspend",
        label: "Sleep",
        icon: "bedtime",
        // lock first so the machine wakes up into the lock screen
        run: () => {
            lock()
            setTimeout(() => sh(["systemctl", "suspend"]), 600)
        },
    },
    {
        id: "logout",
        label: "Log out",
        icon: "logout",
        run: () => (which("hyprshutdown") ? sh(["hyprshutdown"]) : dsp.exit()),
    },
    { id: "reboot", label: "Restart", icon: "restart_alt", run: () => sh(["systemctl", "reboot"]), danger: true },
    { id: "shutdown", label: "Shut down", icon: "power_settings_new", run: () => sh(["systemctl", "poweroff"]), danger: true },
    {
        id: "firmware",
        label: "BIOS",
        icon: "memory_alt",
        run: () => sh(["systemctl", "reboot", "--firmware-setup"]),
        danger: true,
    },
]

export default function Session() {
    const buttons: Gtk.Button[] = []

    return (
        <Popup
            name="session"
            layout="center"
            dim
            coverBar
            class="session-window"
            duration={180}
            onOpen={() => setTimeout(() => buttons[0]?.grab_focus(), 50)}
        >
            <box class="session" orientation={Gtk.Orientation.VERTICAL} spacing={24}>
                <label class="session-title" label="See you soon" />
                <box spacing={18} halign={Gtk.Align.CENTER}>
                    {actions.map((a) => (
                        <box orientation={Gtk.Orientation.VERTICAL} spacing={10}>
                            <button
                                class={`session-button ${a.danger ? "danger" : ""}`}
                                $={(self) => buttons.push(self)}
                                onClicked={() => {
                                    closePopup("session")
                                    setTimeout(a.run, 220)
                                }}
                            >
                                <Icon name={a.icon} size={36} />
                            </button>
                            <label class="session-label" label={a.label} />
                        </box>
                    ))}
                </box>
                <label class="session-hint" label="Arrow keys to move · Enter to select · Esc to cancel" />
            </box>
        </Popup>
    )
}
