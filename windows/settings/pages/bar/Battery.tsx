// How the battery level is shown.
import { batteryPresent } from "../../../../shared/services/devices/battery"
import { settings } from "../../../../shared/settings/options"
import { ChoiceRow, SwitchRow } from "../../rows/controls"
import { Section } from "../../rows/layout"

export function Battery() {
    const { battery, batteryStrip } = settings
    return (
        <Section folded title="Battery" hint="The color changes below 50% and below 20%" visible={batteryPresent}>
            <ChoiceRow
                title="Colors"
                option={battery.colors}
                options={[
                    { id: "health", label: "Green, yellow, red" },
                    { id: "theme", label: "Theme" },
                ]}
            />
            <SwitchRow title="Also at 100%" hint="Otherwise nothing is colored when the battery is full" option={battery.colorFull} />
            <SwitchRow title="Line under the icon" option={battery.underline} />
            <SwitchRow
                title="Fill the bar up to the charge level"
                hint="Full width and floating bars only"
                option={batteryStrip.enabled}
            />
        </Section>
    )
}
