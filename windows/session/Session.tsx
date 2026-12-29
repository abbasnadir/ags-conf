// Power menu. Its buttons are in shared/services/power/actions.ts.
import { Gtk } from "ags/gtk4"
import { createComputed, For } from "gnim"
import { closePopup } from "../../shared/services/popups"
import { POWER_ACTIONS } from "../../shared/services/power/actions"
import { canLock } from "../../shared/services/power/can-lock"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { Popup } from "../../shared/ui/Popup"

export default function Session() {
    const actions = createComputed(() =>
        settings.power
            .menu()
            .filter((id) => id !== "lock" || canLock())
            .flatMap((id) => POWER_ACTIONS.find((a) => a.id === id) ?? []),
    )

    return (
        <Popup name="session" layout="center" dim coverBar class="session-window" duration={180}>
            <box class="session" orientation={Gtk.Orientation.VERTICAL} spacing={24}>
                <label class="session-title" label="See you soon" />
                <box
                    spacing={18}
                    halign={Gtk.Align.CENTER}
                    onMap={(self) => self.get_first_child()?.child_focus(Gtk.DirectionType.TAB_FORWARD)}
                >
                    <For each={actions}>
                        {(a) => (
                            <box orientation={Gtk.Orientation.VERTICAL} spacing={10}>
                                <button
                                    class={`session-button ${a.danger ? "danger" : ""}`}
                                    onClicked={() => {
                                        closePopup("session")
                                        setTimeout(a.run, 220)
                                    }}
                                >
                                    <Icon name={a.icon} size={36} />
                                </button>
                                <label class="session-label" label={a.label} />
                            </box>
                        )}
                    </For>
                </box>
                <label class="session-hint" label="Arrow keys to move · Enter to select · Esc to cancel" />
            </box>
        </Popup>
    )
}
