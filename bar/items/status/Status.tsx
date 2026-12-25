// Status icons: sound, network, Bluetooth, battery and what is turned on. A click opens the sidebar.
import { createComputed } from "gnim"
import { dnd } from "../../../shared/services/desktop/notifications"
import { changeVolume, micMuted, speaker, speakerIcon, speakerMuted } from "../../../shared/services/devices/audio"
import { batteryPresent } from "../../../shared/services/devices/battery"
import { btConnected, btIcon } from "../../../shared/services/devices/bluetooth"
import { fanMode } from "../../../shared/services/devices/fans"
import { networkIcon } from "../../../shared/services/devices/network"
import { powerProfile } from "../../../shared/services/devices/power-profile"
import { popupOpen, togglePopup } from "../../../shared/services/popups"
import { caffeine } from "../../../shared/services/power/caffeine"
import { nightLight } from "../../../shared/services/power/night-light"
import { preset } from "../../../shared/services/power/presets"
import { itemOption } from "../../../shared/settings/bar"
import { settings } from "../../../shared/settings/options"
import { Icon } from "../../../shared/ui/Icon"
import { onScroll } from "../../../shared/ui/gestures"
import { Battery } from "./Battery"

const PROFILE_ICONS: Record<string, string> = { "performance": "bolt", "power-saver": "eco" }

export function Status() {
    const profileIcon = powerProfile((p) => PROFILE_ICONS[p] ?? "")

    const compact = settings.bar.compactStatus
    const hidden = itemOption<string[]>("status", "hidden", [])
    /** Visible when `when` holds and the icon isn't turned off in Customize. */
    const shown = (icon: string, when: () => boolean = () => true) =>
        createComputed(() => !hidden().includes(icon) && when())

    return (
        <button
            class={popupOpen("sidebar")((o) => `bar-group indicators ${o ? "active" : ""}`)}
            onClicked={() => togglePopup("sidebar")}
            $={(self) => onScroll(self, (dy) => changeVolume(speaker.peek(), dy < 0 ? 0.05 : -0.05))}
        >
            <box spacing={10}>
                <box visible={shown("mode", () => preset() === "gaming")}>
                    <Icon name="sports_esports" size={17} class="indicator accent" />
                </box>
                <box visible={shown("mode", () => preset() === "saver")}>
                    <Icon name="energy_savings_leaf" size={17} class="indicator accent" />
                </box>
                <box visible={shown("profile", () => profileIcon() !== "")}>
                    <Icon name={profileIcon} size={17} class="indicator" />
                </box>
                <box visible={shown("fan", () => fanMode() === "max")}>
                    <Icon name="mode_fan" size={17} class="indicator accent" />
                </box>
                <box visible={shown("caffeine", caffeine)}>
                    <Icon name="coffee" size={17} class="indicator" />
                </box>
                <box visible={shown("nightlight", nightLight)}>
                    <Icon name="nightlight" size={17} class="indicator" />
                </box>
                <box visible={shown("dnd", dnd)}>
                    <Icon name="do_not_disturb_on" size={17} class="indicator" />
                </box>
                <box visible={shown("mic", micMuted)}>
                    <Icon name="mic_off" size={17} class="indicator warn" />
                </box>
                <box visible={shown("sound", () => !compact() || speakerMuted())}>
                    <Icon name={speakerIcon} size={18} class="indicator" />
                </box>
                <box visible={shown("network")}>
                    <Icon name={networkIcon} size={18} class="indicator" />
                </box>
                <box visible={shown("bluetooth", () => !compact() || btConnected())}>
                    <Icon name={btIcon} size={18} class="indicator" />
                </box>
                <Battery visible={shown("battery", batteryPresent)} percent={shown("percent")} />
            </box>
        </button>
    )
}
