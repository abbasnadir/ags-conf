// What this PC has, and help for hardware that isn't found.
import { Accessor, createComputed } from "gnim"
import { backlights } from "../../../../shared/services/devices/brightness"
import { detectedFanPath, fanFile, hasCoolerControl, hasFanControl, hasFanSpeeds } from "../../../../shared/services/devices/fans"
import { canSwitchGpu } from "../../../../shared/services/devices/gpu"
import { detectedModel } from "../../../../shared/services/devices/hardware"
import { profileChoices } from "../../../../shared/services/devices/power-profile"
import { fanCount, hasGpuSensor } from "../../../../shared/services/devices/sensors"
import { settings } from "../../../../shared/settings/options"
import { ChipsRow, TextRow } from "../../rows/controls"
import { Disclosure, Section } from "../../rows/layout"

function Found({ label, value }: { label: string; value: string | Accessor<string> }) {
    return (
        <box spacing={12}>
            <label class="hint" label={label} widthChars={16} xalign={0} />
            <label label={value} xalign={0} wrap hexpand />
        </box>
    )
}

const number = (t: string) => (/^\d{1,3}$/.test(t.trim()) ? t.trim() : null)

export function Hardware() {
    const { hardware } = settings
    const fans = createComputed(() => {
        if (hasCoolerControl) return `${fanCount || 1}, controlled by CoolerControl`
        if (hasFanControl()) return `${fanCount || 1}, automatic or full speed`
        if (hardware.fanPath() || detectedFanPath) return `${fanCount || 1}, you can control them after adding the udev rule from docs/troubleshooting.md`
        return fanCount ? `${fanCount}, speed can only be read` : "None found"
    })
    return (
        <Section folded title="Hardware">
            <Disclosure title="What was found"
                hint="You only see options that your PC supports."
                end={(<label class="row-value" label={detectedModel} />) as JSX.Element}>
                <Found label="Fans" value={fans} />
                <Found
                    label="Custom fan speeds"
                    value={hasCoolerControl ? "Yes, in CoolerControl" : hasFanSpeeds ? "Yes, once CoolerControl is installed" : "Not supported by this PC"}
                />
                <Found label="Power profiles" value={profileChoices.length ? "Yes" : "No, needs power-profiles-daemon or tuned-ppd"} />
                <Found label="GPU temperature" value={hasGpuSensor ? "Yes" : "No"} />
                <Found label="GPU switching" value={canSwitchGpu((c) => (c ? "Yes" : "No"))} />
                <Found label="Backlight" value={backlights.join(", ") || "None"} />
            </Disclosure>
            {backlights.length > 1 && (
                <ChipsRow
                    title="Backlight"
                    hint="Restart the shell to use your choice."
                    option={hardware.backlight}
                    options={[{ id: "", label: "Default" }, ...backlights.map((b) => ({ id: b, label: b }))]}
                />
            )}
            <Disclosure title="Set up fan control yourself" hint="You only need this if the shell didn't find your fans." visible={!hasCoolerControl}>
                <TextRow
                    title="File"
                    width={38}
                    option={hardware.fanPath}
                    placeholder={detectedFanPath || "/sys/class/hwmon/hwmon3/pwm1_enable"}
                    parse={(text) => (text.trim() ? fanFile(text) : "")}
                />
                <TextRow title="Value for automatic" width={6} option={hardware.fanAuto} parse={number} />
                <TextRow title="Value for full speed" width={6} option={hardware.fanMax} parse={number} />
            </Disclosure>
        </Section>
    )
}
