// The round on/off buttons. Names for Customize are in shared/settings/sidebar-parts.ts.
import { dnd, setDnd } from "../../shared/services/desktop/notifications"
import { micMuted, microphone, toggleMute } from "../../shared/services/devices/audio"
import { toggleMode } from "../../shared/services/look/saved-themes"
import { caffeine, setCaffeineEnabled } from "../../shared/services/power/caffeine"
import { nightLight, setNightLightEnabled } from "../../shared/services/power/night-light"
import { applyPreset, preset } from "../../shared/services/power/presets"
import { settings } from "../../shared/settings/options"
import { Arranged } from "../Arranged"
import { RoundToggle } from "./RoundToggle"

const presetToggle = (id: "gaming" | "saver", icon: string, tooltip: string) => () =>
    (
        <RoundToggle
            icon={icon}
            tooltip={tooltip}
            active={preset((p) => p === id)}
            onClicked={() => applyPreset(preset.peek() === id ? "none" : id)}
        />
    ) as JSX.Element

const TOGGLE_WIDGETS: Record<string, () => JSX.Element> = {
    dnd: () => (
        <RoundToggle
            icon={dnd((d) => (d ? "do_not_disturb_on" : "do_not_disturb_off"))}
            tooltip="Do not disturb"
            active={dnd}
            onClicked={() => setDnd(!dnd.peek())}
        />
    ),
    nightlight: () => (
        <RoundToggle
            icon="nightlight"
            tooltip="Night light"
            active={nightLight}
            onClicked={() => setNightLightEnabled(!nightLight.peek())}
        />
    ),
    caffeine: () => (
        <RoundToggle
            icon="coffee"
            tooltip="Keep awake"
            active={caffeine}
            onClicked={() => setCaffeineEnabled(!caffeine.peek())}
        />
    ),
    mic: () => (
        <RoundToggle
            icon={micMuted((m) => (m ? "mic_off" : "mic"))}
            tooltip="Microphone"
            active={micMuted((m) => !m)}
            onClicked={() => toggleMute(microphone.peek())}
        />
    ),
    dark: () => (
        <RoundToggle
            icon={settings.theme.mode.get((m) => (m === "dark" ? "dark_mode" : "light_mode"))}
            tooltip="Dark mode"
            active={settings.theme.mode.get((m) => m === "dark")}
            onClicked={toggleMode}
        />
    ),
    gaming: presetToggle("gaming", "sports_esports", "Gaming mode"),
    saver: presetToggle("saver", "energy_savings_leaf", "Battery mode"),
}

export function QuickToggles() {
    return <Arranged class="round-toggles" option={settings.sidebar.toggles} parts={TOGGLE_WIDGETS} spacing={8} homogeneous />
}
