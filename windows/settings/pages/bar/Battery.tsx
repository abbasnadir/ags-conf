// Screen of the battery: how the bar shows it, and its colors.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { batteryIcon, batterySecondColor, colorIcon, pickedColor, usualColor } from "../../../../shared/services/devices/battery"
import { itemOption } from "../../../../shared/settings/bar"
import { settings } from "../../../../shared/settings/options"
import { Option } from "../../../../shared/settings/store"
import { goBack } from "../../nav"
import { ColorRow } from "../../rows/ColorRow"
import { ChoiceRow, percent, px, SliderRow, SwitchRow } from "../../rows/controls"
import { Page, Section } from "../../rows/layout"

const { battery, batteryStrip } = settings
const hidden = itemOption<string[]>("status", "hidden", [])

/** Whether a part of the status icons is shown. The setting lists what isn't. */
function shown(part: string): Option<boolean> {
    const get = hidden.get((list) => !list.includes(part))
    const set = (on: boolean) => hidden.set(on ? hidden.peek().filter((p) => p !== part) : [...hidden.peek(), part])
    return Object.assign(() => get(), { get, peek: () => get.peek(), set })
}
const icon = shown("battery")
const COLORS = ["good", "mid", "low", "charging", "second", "empty", "head"] as const
const picked = Object.fromEntries(COLORS.map((c) => [c, pickedColor(c)])) as Record<(typeof COLORS)[number], Option<string>>
const hasHead = picked.head.get((c) => c !== "none")
const anyPicked = createComputed(() => COLORS.some((c) => picked[c]() !== ""))

const below = (v: number) => `${v}%`

export function BatteryScreen() {
    return (
        <Page
            title="Battery"
            icon={batteryIcon}
            onBack={goBack}
            end={
                (
                    <button
                        class="pill-button"
                        valign={Gtk.Align.CENTER}
                        visible={anyPicked}
                        onClicked={() => battery.own.set({ ...battery.own.peek(), [battery.colors.peek()]: {} })}
                    >
                        <label label="Reset colors" />
                    </button>
                ) as JSX.Element
            }
        >
            <Section title="Shown as">
                <SwitchRow title="Icon" hint="One of the status icons" option={icon} />
                <SwitchRow title="Percentage" option={shown("percent")} visible={icon.get} />
                <SwitchRow title="Color the icon" hint="Otherwise it looks like the other status icons" option={colorIcon} visible={icon.get} />
                <SwitchRow title="Line under the icon" option={battery.underline} visible={icon.get} />
                <SliderRow
                    title="Thickness of the line"
                    option={battery.lineHeight}
                    min={1}
                    max={8}
                    step={1}
                    format={px}
                    visible={createComputed(() => icon() && battery.underline())}
                />
                <SwitchRow title="Fill the bar up to the charge level" hint="Full width and floating bars only" option={batteryStrip.enabled} />
                <SliderRow
                    title="Strength of the fill"
                    option={batteryStrip.strength}
                    min={0.3}
                    max={2.5}
                    step={0.1}
                    format={percent}
                    visible={batteryStrip.enabled.get}
                />
            </Section>
            <Section title="Colors" hint="Of everything above that is on">
                <ChoiceRow
                    title="Start with"
                    hint="Each has its own changes below"
                    option={battery.colors}
                    options={[
                        { id: "health", label: "Green, yellow, red" },
                        { id: "theme", label: "Theme" },
                    ]}
                />
                <ColorRow title="High" option={picked.good} usualColor={usualColor("good")} />
                <ColorRow title="Medium" option={picked.mid} usualColor={usualColor("mid")} />
                <ColorRow title="Low" option={picked.low} usualColor={usualColor("low")} />
                <ColorRow title="While charging" option={picked.charging} usual="None" hint="The same color for every level" />
                <ColorRow title="Second color" hint="Makes it a gradient that ends in this color" option={picked.second} usual="None" />
                <ColorRow title="Used up part" hint="The rest of the line and of the bar" option={picked.empty} />
            </Section>
            <Section title="Head" hint="The end of the charge">
                <ColorRow title="Color" option={picked.head} usualColor={batterySecondColor} allowNone />
                <ChoiceRow
                    title="Shape"
                    option={battery.headShape}
                    options={[
                        { id: "line", label: "Line" },
                        { id: "glow", label: "Fading in" },
                    ]}
                    visible={hasHead}
                />
                <SliderRow title="Size" option={battery.headSize} min={1} max={120} step={1} format={px} visible={hasHead} />
            </Section>
            <Section folded title="When the color changes">
                <SliderRow title="Medium below" option={battery.medium} min={5} max={95} step={5} format={below} />
                <SliderRow title="Low below" option={battery.low} min={5} max={95} step={5} format={below} />
                <SwitchRow title="Color at 100%" hint="Otherwise nothing is colored when the battery is full" option={battery.colorFull} />
            </Section>
        </Page>
    )
}
