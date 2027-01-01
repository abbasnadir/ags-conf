// Screen of one bar item.
import { Gtk } from "ags/gtk4"
import { hasFanControl } from "../../../../shared/services/devices/fans"
import { batteryPresent } from "../../../../shared/services/devices/battery"
import { itemOption, MODULE_INFO } from "../../../../shared/settings/bar"
import { BarModule } from "../../../../shared/settings/bar-layouts"
import { clock, formatNow } from "../../../../shared/settings/clock"
import { commandOption } from "../../../../shared/settings/commands"
import { settings } from "../../../../shared/settings/options"
import { Option } from "../../../../shared/settings/store"
import { WorkspaceStyle } from "../../../../shared/settings/types"
import { tell, tellCommand } from "../../feedback"
import { goBack, goOn } from "../../nav"
import { ColorRow } from "../../rows/ColorRow"
import { IconRow } from "../../rows/IconRow"
import { Chips, ChoiceRow, percent, px, SliderRow, SwitchRow, TextField, TextRow } from "../../rows/controls"
import { Block, Disclosure, LinkRow, Page, Row, Section } from "../../rows/layout"
import { PartsRow } from "../../rows/lists"
import { ScopeButton } from "../../rows/ScopeButton"
import { edgeName, modules, place, slotOf } from "./items"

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
]

/** Leaves out icons that could never show up on this PC. */
const available = (id: string) => id !== "fan" || hasFanControl.peek()

const WORKSPACE_STYLES: { id: WorkspaceStyle; label: string }[] = [
    { id: "preview", label: "Preview" },
    { id: "numbers", label: "Number or icon" },
    { id: "dots", label: "Dot" },
]

/** What belongs to an item but has a place of its own */
const RELATED: Partial<Record<BarModule, { title: string; path: string }>> = {
    launcher: { title: "Window with the launcher", path: "windows/overview" },
    workspaces: { title: "Names, icons and shortcuts of the workspaces", path: "workspaces" },
    media: { title: "Window of the music player", path: "windows/media" },
    status: { title: "Sidebar", path: "sidebar" },
    notifications: { title: "Notifications on the screen", path: "windows/notifications" },
    ai: { title: "Window of the AI chat", path: "windows/ai" },
    power: { title: "Buttons of the power menu", path: "windows/session" },
}

/** Ready-made formats, shown as they would look now, and a field for an own one. */
function FormatRow({ title, option, formats, codes }: { title: string; option: Option<string>; formats: string[]; codes: string }) {
    return (
        <Block title={title}>
            <Chips option={option} options={formats.map((f) => ({ id: f, label: formatNow(f) || "None" }))} />
            <box spacing={12}>
                <label class="hint" hexpand halign={Gtk.Align.START} label={`You can also write your own: ${codes}`} />
                <TextField option={option} width={18} parse={(text) => (formatNow(text) === null ? null : text.trim())} />
            </box>
        </Block>
    )
}

/** Rows that only this item has. */
function OwnOptions({ id }: { id: BarModule }) {
    const { bar } = settings
    switch (id) {
        case "clock":
            return [
                <FormatRow
                    title="Time"
                    option={clock.time}
                    formats={["%H:%M", "%H:%M:%S", "%-I:%M %p", "%-I:%M:%S %p", "%-I:%M"]}
                    codes="%H or %-I hours, %M minutes, %S seconds, %p AM or PM"
                />,
                <FormatRow
                    title="Date"
                    option={clock.date}
                    formats={["", "%a %d %b", "%A", "%A, %d %B", "%d/%m", "%m/%d", "%Y-%m-%d"]}
                    codes="%a or %A weekday, %d day, %b or %B month, %V week"
                />,
                <ChoiceRow
                    title="Place of the date"
                    option={clock.layout}
                    options={[
                        { id: "before", label: "Before" },
                        { id: "beside", label: "After" },
                        { id: "below", label: "Below" },
                    ]}
                    visible={clock.date.get((d) => d !== "")}
                />,
                <SliderRow title="Size of the time" option={clock.timeSize} min={10} max={28} step={1} format={px} />,
                <SliderRow
                    title="Size of the date"
                    option={clock.dateSize}
                    min={8}
                    max={22}
                    step={1}
                    format={px}
                    visible={clock.date.get((d) => d !== "")}
                />,
                <ChoiceRow
                    title="Thickness of the time"
                    option={clock.weight}
                    options={[
                        { id: "300", label: "Thin" },
                        { id: "500", label: "Normal" },
                        { id: "700", label: "Bold" },
                    ]}
                />,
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
                <SwitchRow title="Hide icons behind an arrow" option={bar.collapseTray} />,
                <SliderRow title="Icon size" option={itemOption("tray", "size", 16)} min={12} max={28} step={1} format={px} />,
            ]
        case "status":
            return [
                <PartsRow
                    title="Icons"
                    option={itemOption<string[]>("status", "hidden", [])}
                    parts={STATUS_PARTS.filter((p) => available(p.id))}
                />,
                <SwitchRow
                    title="Only when needed"
                    hint="You only see Bluetooth when it is connected, and sound when it is muted."
                    option={bar.compactStatus}
                />,
                <LinkRow
                    title="Battery"
                    visible={batteryPresent}
                    onClicked={() => goOn("bar/battery")}
                />,
            ]
        case "notifications":
            return [<SwitchRow title="Number of notifications" option={itemOption("notifications", "count", true)} />]
        case "workspaces":
            return [
                <ChoiceRow title="Show as" option={bar.workspaceStyle} options={WORKSPACE_STYLES} />,
                <SliderRow
                    title="Size of previews"
                    option={bar.previewSize}
                    min={0.5}
                    max={1}
                    step={0.05}
                    format={percent}
                    visible={bar.workspaceStyle.get((s) => s === "preview")}
                />,
                <ChoiceRow
                    title="Empty workspaces"
                    option={bar.emptyWorkspaces}
                    options={[
                        { id: "hide", label: "Hide" },
                        { id: "next", label: "Show the next one" },
                    ]}
                />,
                <ChoiceRow
                    title="When there is no room left"
                    option={bar.overflow}
                    options={[
                        { id: "menu", label: "Menu" },
                        { id: "rows", label: "Second row" },
                    ]}
                />,
            ]
        default: {
            const { fallback, icons } = ICONS[id]!
            return [<IconRow title="Icon" option={itemOption(id, "icon", fallback)} icons={icons} />]
        }
    }
}

/** Everything that can be changed about one bar item, except its position. */
export function ItemScreen({ id }: { id: BarModule }) {
    const { label, icon } = MODULE_INFO[id]
    const related = RELATED[id]
    const click = (title: string, button: "middle" | "right") => (
        <TextRow
            title={title}
            placeholder="Any command, e.g. firefox"
            option={commandOption(`item:${id}:${button}`)}
            onSaved={(run) => (run ? tellCommand(run, `${title} on “${label}” saved`) : tell(`${title} is back to default`))}
        />
    )
    return (
        <Page title={label} icon={icon} onBack={goBack}>
            <Section visible={modules.get((l) => !slotOf(l, id))}>
                <Row title="This item is hidden" hint="You only see your changes when it's in a bar.">
                    {(["top", "bottom"] as const).map((edge) => (
                        <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => place(id, `${edge}-right`)}>
                            <label label={`Put it in the ${edgeName(edge).toLowerCase()}`} />
                        </button>
                    ))}
                </Row>
            </Section>
            <Section title="Options">{OwnOptions({ id }) as JSX.Element[]}</Section>
            <Section title="Colors" end={(<ScopeButton id="items" />) as JSX.Element}>
                <ColorRow title="Color" option={itemOption(id, "color", "")} />
                <ColorRow title="Background" hint="You can change all items at once in Bar > All items." option={itemOption(id, "background", "")} allowNone />
            </Section>
            <Section title="More">
                <Disclosure title="Extra click actions">
                    {click("Middle click", "middle")}
                    {click("Right click", "right")}
                </Disclosure>
                {!!related && <LinkRow title={related.title} onClicked={() => goOn(related.path)} />}
            </Section>
        </Page>
    )
}
