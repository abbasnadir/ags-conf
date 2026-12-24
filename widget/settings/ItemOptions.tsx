import { Gtk } from "ags/gtk4"
import { With, createComputed, Accessor } from "gnim"
import { BarModule, itemOption, settings } from "../../lib/settings"
import { MODULE_INFO } from "../bar/layout"
import { ChipsRow, ColorRow, IconRow, PartsRow, Section, SliderRow, SwitchRow, TextRow } from "./common"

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

const px = (v: number) => `${v} px`

function OwnOptions({ id }: { id: BarModule }) {
    const { bar } = settings
    switch (id) {
        case "clock":
            return (
                <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                    <ChipsRow
                        title="Time"
                        option={itemOption("clock", "time", "%H:%M")}
                        options={[
                            { id: "%H:%M", label: "18:05" },
                            { id: "%H:%M:%S", label: "18:05:09" },
                            { id: "%-I:%M %p", label: "6:05 PM" },
                        ]}
                    />
                    <ChipsRow
                        title="Date"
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
                    <TextRow
                        title="Own date format"
                        hint="%a weekday, %d day, %b month, %V week number"
                        option={itemOption("clock", "date", "%a %d %b")}
                    />
                </box>
            )
        case "window":
            return (
                <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                    <SwitchRow title="App icon" option={itemOption("window", "icon", true)} />
                    <SliderRow title="Longest title" option={bar.titleLength} min={10} max={80} step={1} />
                </box>
            )
        case "media":
            return (
                <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                    <SwitchRow title="Song title" option={itemOption("media", "title", true)} />
                    <SliderRow title="Longest title" option={itemOption("media", "length", 36)} min={10} max={80} step={1} />
                </box>
            )
        case "tray":
            return (
                <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                    <SwitchRow title="Fold icons" hint="Hide them behind an arrow" option={bar.collapseTray} />
                    <SliderRow title="Icon size" option={itemOption("tray", "size", 16)} min={12} max={28} step={1} format={px} />
                </box>
            )
        case "status":
            return (
                <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                    <PartsRow
                        title="Icons"
                        hint="Click one to turn it off"
                        option={itemOption<string[]>("status", "hidden", [])}
                        parts={STATUS_PARTS}
                    />
                    <SwitchRow
                        title="Only when needed"
                        hint="Show Bluetooth only when connected and sound only when muted"
                        option={bar.compactStatus}
                    />
                </box>
            )
        case "notifications":
            return <SwitchRow title="Number of notifications" option={itemOption("notifications", "count", true)} />
        case "workspaces":
            return <label class="hint" halign={Gtk.Align.START} label="Names, icons and previews are on the Workspaces page." />
        default: {
            const { fallback, icons } = ICONS[id]!
            return <IconRow title="Icon" option={itemOption(id, "icon", fallback)} icons={icons} />
        }
    }
}

/** Everything that can be changed about the bar item selected in the layout editor. */
export default function ItemOptions({ selected }: { selected: Accessor<BarModule | null> }) {
    const shown = createComputed(() => selected() !== null)
    return (
        <box visible={shown}>
            <With value={selected}>
                {(id) =>
                    id && (
                        <Section title={`${MODULE_INFO[id].label} options`}>
                            <OwnOptions id={id} />
                            <ColorRow title="Color" option={itemOption(id, "color", "")} />
                            <ColorRow title="Background" option={itemOption(id, "background", "")} allowNone />
                            <TextRow
                                title="Middle click runs"
                                hint="Leave empty for the usual action"
                                placeholder="Command"
                                option={itemOption(id, "middle", "")}
                            />
                            <TextRow
                                title="Right click runs"
                                hint="Leave empty for the usual action"
                                placeholder="Command"
                                option={itemOption(id, "right", "")}
                            />
                        </Section>
                    )
                }
            </With>
        </box>
    )
}
