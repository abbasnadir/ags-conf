// Options of each bar item.
import { Gtk } from "ags/gtk4"
import { batteryPresent } from "../../../../shared/services/devices/battery"
import { hasFanControl } from "../../../../shared/services/devices/fans"
import { itemOption } from "../../../../shared/settings/bar"
import { BarModule } from "../../../../shared/settings/bar-layouts"
import { settings } from "../../../../shared/settings/options"
import { ColorRow } from "../../rows/ColorRow"
import { IconRow } from "../../rows/IconRow"
import { Chips, ChoiceRow, SliderRow, SwitchRow, TextField, TextRow } from "../../rows/controls"
import { Block, Disclosure, Section } from "../../rows/layout"
import { PartsRow } from "../../rows/lists"

const ICONS: Partial<Record<BarModule, { fallback: string; icons: string[] }>> = {
    launcher: {
        fallback: "apps",
        icons: ["apps", "grid_view", "search", "rocket_launch", "widgets", "menu", "star", "bolt", "pets", "home", "blur_on", "hub"],
    },
    ai: {
        fallback: "smart_toy",
        icons: ["smart_toy", "auto_awesome", "forum", "psychology", "neurology", "chat", "robot_2", "lightbulb"],
    },
    power: {
        fallback: "power_settings_new",
        icons: ["power_settings_new", "logout", "mode_off_on", "exit_to_app", "bedtime", "settings_power"],
    },
}

const STATUS_PARTS = [
    { id: "mode", label: "Gaming / Battery mode" },
    { id: "profile", label: "Power profile" },
    { id: "fan", label: "Fans at max" },
    { id: "caffeine", label: "Keep awake" },
    { id: "nightlight", label: "Night light" },
    { id: "dnd", label: "Do not disturb" },
    { id: "mic", label: "Muted microphone" },
    { id: "sound", label: "Sound" },
    { id: "network", label: "Network" },
    { id: "bluetooth", label: "Bluetooth" },
    { id: "battery", label: "Battery" },
    { id: "percent", label: "Battery percentage" },
]

/** Leaves out icons that could never show up on this PC. */
const available = (id: string) =>
    id === "fan" ? hasFanControl.peek() : id === "battery" || id === "percent" ? batteryPresent.peek() : true

const px = (v: number) => `${v} px`

/** Rows that only this item has. */
function OwnOptions({ id }: { id: BarModule }) {
    const { bar } = settings
    switch (id) {
        case "clock":
            return [
                <ChoiceRow
                    title="Time"
                    option={itemOption("clock", "time", "%H:%M")}
                    options={[
                        { id: "%H:%M", label: "18:05" },
                        { id: "%H:%M:%S", label: "18:05:09" },
                        { id: "%-I:%M %p", label: "6:05 PM" },
                    ]}
                />,
                <Block title="Date">
                    <Chips
                        option={itemOption("clock", "date", "%a %d %b")}
                        options={[
                            { id: "", label: "None" },
                            { id: "%a %d %b", label: "Thu 24 Dec" },
                            { id: "%A", label: "Thursday" },
                            { id: "%d/%m", label: "24/12" },
                            { id: "%m/%d", label: "12/24" },
                            { id: "%Y-%m-%d", label: "2026-12-24" },
                        ]}
                    />
                    <box spacing={12}>
                        <label
                            class="hint"
                            hexpand
                            halign={Gtk.Align.START}
                            label="Or your own: %a weekday, %d day, %b month, %V week"
                        />
                        <TextField option={itemOption("clock", "date", "%a %d %b")} width={18} />
                    </box>
                </Block>,
            ]
        case "window":
            return [
                <SwitchRow title="App icon" option={itemOption("window", "icon", true)} />,
                <SliderRow title="Longest title" option={bar.titleLength} min={10} max={80} step={1} />,
            ]
        case "media":
            return [
                <SwitchRow title="Song title" option={itemOption("media", "title", true)} />,
                <SliderRow title="Longest title" option={itemOption("media", "length", 36)} min={10} max={80} step={1} />,
            ]
        case "tray":
            return [
                <SwitchRow title="Fold icons" hint="Hide them behind an arrow" option={bar.collapseTray} />,
                <SliderRow title="Icon size" option={itemOption("tray", "size", 16)} min={12} max={28} step={1} format={px} />,
            ]
        case "status":
            return [
                <PartsRow
                    title="Icons"
                    hint="Click one to turn it on or off"
                    option={itemOption<string[]>("status", "hidden", [])}
                    parts={STATUS_PARTS.filter((p) => available(p.id))}
                />,
                <SwitchRow
                    title="Only when needed"
                    hint="Show Bluetooth only when connected and sound only when muted"
                    option={bar.compactStatus}
                />,
            ]
        case "notifications":
            return [<SwitchRow title="Number of notifications" option={itemOption("notifications", "count", true)} />]
        case "workspaces":
            return [
                <Block>
                    <label class="hint" halign={Gtk.Align.START} label="Names, icons and previews are on the Workspaces page." />
                </Block>,
            ]
        default: {
            const { fallback, icons } = ICONS[id]!
            return [<IconRow title="Icon" option={itemOption(id, "icon", fallback)} icons={icons} />]
        }
    }
}

/** Everything that can be changed about one bar item, except its position. */
export default function ItemOptions({ id }: { id: BarModule }) {
    return (
        <Section title="Options">
            {OwnOptions({ id }) as JSX.Element[]}
            <ColorRow title="Color" option={itemOption(id, "color", "")} />
            <ColorRow title="Background" option={itemOption(id, "background", "")} allowNone />
            <Disclosure title="Extra click actions" hint="Run your own command with a middle or right click">
                <TextRow title="Middle click" placeholder="Usual action" option={itemOption(id, "middle", "")} />
                <TextRow title="Right click" placeholder="Usual action" option={itemOption(id, "right", "")} />
            </Disclosure>
        </Section>
    )
}
