// Customize > This PC.
import { Gtk } from "ags/gtk4"
import { createState, Accessor, createComputed } from "gnim"
import { monitorModes } from "../../../shared/lib/hyprland"
import { backlights } from "../../../shared/services/devices/brightness"
import { detectedFanPath, fanFile, hasFanControl } from "../../../shared/services/devices/fans"
import { canSwitchGpu } from "../../../shared/services/devices/gpu"
import { detectedModel } from "../../../shared/services/devices/hardware"
import { profileChoices } from "../../../shared/services/devices/power-profile"
import { fanCount, hasGpuSensor } from "../../../shared/services/devices/sensors"
import { settings } from "../../../shared/settings/options"
import { Flow } from "../../../shared/ui/Flow"
import { ChipsRow, SwitchRow, TextRow } from "../rows/controls"
import { Disclosure, Page, Section, Texts } from "../rows/layout"

const [monitors, setMonitors] = createState<{ name: string; modes: string[] }[]>([])

/** Screens can be plugged in at any time, so this runs whenever the window opens. */
export const refreshMonitors = () => void monitorModes().then(setMonitors)

function Found({ label, value }: { label: string; value: string | Accessor<string> }) {
    return (
        <box spacing={12}>
            <label class="hint" label={label} widthChars={16} xalign={0} />
            <label label={value} xalign={0} wrap hexpand />
        </box>
    )
}

function Modes() {
    const { presets } = settings
    const screen = createComputed(
        () =>
            monitors().find((m) => m.name === presets.monitor()) ??
            monitors().find((m) => /^(eDP|LVDS|DSI)/.test(m.name)) ??
            monitors()[0],
    )
    const modes = createComputed(() => (screen()?.modes ?? []).slice(0, 12))
    const canSwitch = modes((m) => m.length > 1)
    const picker = (title: string, option: typeof presets.monitor, choices: Accessor<string[]>) => (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={6} visible={choices((c) => c.length > 1)}>
            <Texts title={title} />
            <Flow items={choices((c) => ["", ...c])} perLine={5}>
                {(id) => (
                    <button class={option.get((v) => `chip ${v === id ? "active" : ""}`)} onClicked={() => option.set(id)}>
                        <label label={id ? id.replace(/@(\d+).*/, " · $1 Hz") : "Automatic"} />
                    </button>
                )}
            </Flow>
        </box>
    )
    return (
        <Section title="Gaming and Battery modes" hint="What changes when you pick a mode in the sidebar">
            <SwitchRow title="Fans at full speed while gaming" option={presets.maxFans} visible={hasFanControl} />
            <SwitchRow title="Switch the power profile" option={presets.changePower} visible={profileChoices.length > 1} />
            <SwitchRow title="Turn off blur, shadows and animations" option={presets.changeEffects} />
            <SwitchRow title="Change the refresh rate" option={presets.changeRefresh} visible={canSwitch} />
            <Disclosure
                title="Refresh rates"
                hint="Automatic uses the fastest for gaming and the slowest on battery"
                visible={createComputed(() => canSwitch() && presets.changeRefresh())}
            >
                {picker("Screen", presets.monitor, monitors((m) => m.map((x) => x.name)))}
                {picker("Normal and Gaming", presets.highRefresh, modes)}
                {picker("Battery", presets.lowRefresh, modes)}
            </Disclosure>
        </Section>
    )
}

const number = (t: string) => (/^\d{1,3}$/.test(t.trim()) ? t.trim() : null)

export default function DevicePage() {
    const { hardware } = settings
    const fans = createComputed(() => {
        if (hasFanControl()) return `${fanCount || 1}, can be controlled`
        if (hardware.fanPath() || detectedFanPath) return `${fanCount || 1}, control needs the udev rule from docs/troubleshooting.md`
        return fanCount ? `${fanCount}, speed can only be read` : "None found"
    })
    return (
        <Page title="This PC" hint="Options that this PC doesn't support are hidden">
            <Modes />
            <Section title="Performance card in the sidebar">
                <SwitchRow title="Show it" option={hardware.showCard} />
                <SwitchRow title="Temperatures and fan speed" option={hardware.showSensors} visible={hardware.showCard.get} />
                <SwitchRow
                    title="Fan buttons"
                    option={hardware.showFans}
                    visible={createComputed(() => hardware.showCard() && hasFanControl())}
                />
                <SwitchRow
                    title="GPU mode"
                    option={hardware.showGpu}
                    visible={createComputed(() => hardware.showCard() && canSwitchGpu())}
                />
                <TextRow title="Name" option={hardware.name} placeholder={detectedModel} visible={hardware.showCard.get} />
            </Section>
            <Section title="Hardware">
                <Disclosure title="What was found" end={(<label class="row-value" label={detectedModel} />) as JSX.Element}>
                    <Found label="Fans" value={fans} />
                    <Found label="Power profiles" value={profileChoices.length ? "Yes" : "No, needs power-profiles-daemon or tuned-ppd"} />
                    <Found label="GPU temperature" value={hasGpuSensor ? "Yes" : "No"} />
                    <Found label="GPU switching" value={canSwitchGpu((c) => (c ? "Yes" : "No"))} />
                    <Found label="Backlight" value={backlights.join(", ") || "None"} />
                </Disclosure>
                {backlights.length > 1 && (
                    <ChipsRow
                        title="Backlight"
                        hint="Used after the shell restarts"
                        option={hardware.backlight}
                        options={[{ id: "", label: "Automatic" }, ...backlights.map((b) => ({ id: b, label: b }))]}
                    />
                )}
                <Disclosure title="Fan control by hand" hint="Only for laptops whose fans aren't found">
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
        </Page>
    )
}
