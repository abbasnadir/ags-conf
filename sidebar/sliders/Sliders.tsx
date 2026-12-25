// Volume, microphone and brightness.
import { Accessor } from "gnim"
import { clamp } from "../../shared/lib/util"
import {
    micMuted,
    microphone,
    micVolume,
    speaker,
    speakerIcon,
    speakerVolume,
    toggleMute,
} from "../../shared/services/devices/audio"
import { brightness, hasBacklight, setBrightness } from "../../shared/services/devices/brightness"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { Arranged } from "../Arranged"
import { setPage } from "../navigation"

function SliderRow({
    icon,
    value,
    max = 1,
    onChange,
    onIcon,
    onExpand,
}: {
    icon: Accessor<string> | string
    value: Accessor<number>
    max?: number
    onChange: (v: number) => void
    onIcon?: () => void
    onExpand?: () => void
}) {
    return (
        <box class="slider-row" spacing={8}>
            <button class="icon-button" onClicked={() => onIcon?.()} canTarget={!!onIcon} focusable={!!onIcon}>
                <Icon name={icon} size={20} />
            </button>
            <slider
                hexpand
                min={0}
                max={max}
                value={value}
                onChangeValue={(_s, _scroll, v) => onChange(clamp(v, 0, max))}
            />
            <label class="slider-value" widthChars={4} label={value((v) => `${Math.round(v * 100)}%`)} />
            {onExpand && (
                <button class="icon-button" onClicked={onExpand} tooltipText="Devices">
                    <Icon name="chevron_right" size={20} />
                </button>
            )}
        </box>
    )
}

const SLIDER_WIDGETS: Record<string, () => JSX.Element> = {
    volume: () => (
        <SliderRow
            icon={speakerIcon}
            value={speakerVolume}
            max={1.5}
            onChange={(v) => {
                const s = speaker.peek()
                if (s) s.volume = v
            }}
            onIcon={() => toggleMute(speaker.peek())}
            onExpand={() => setPage("audio")}
        />
    ),
    mic: () => (
        <SliderRow
            icon={micMuted((m) => (m ? "mic_off" : "mic"))}
            value={micVolume}
            onChange={(v) => {
                const m = microphone.peek()
                if (m) m.volume = v
            }}
            onIcon={() => toggleMute(microphone.peek())}
        />
    ),
    ...(hasBacklight && {
        brightness: () => (
            <SliderRow
                icon={brightness((b) => (b > 0.66 ? "brightness_high" : b > 0.33 ? "brightness_medium" : "brightness_low"))}
                value={brightness}
                onChange={setBrightness}
            />
        ),
    }),
}

export function Sliders() {
    return <Arranged class="card sliders" option={settings.sidebar.sliders} parts={SLIDER_WIDGETS} spacing={2} vertical />
}
