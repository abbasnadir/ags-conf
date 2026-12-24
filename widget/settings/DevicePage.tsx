import { Gtk } from "ags/gtk4"
import { createComputed, createState } from "gnim"
import { settings } from "../../lib/settings"
import { monitorModes } from "../../lib/hypr"
import {
    canSwitchGpu,
    detectedFanPath,
    detectedModel,
    fanCount,
    fanWritable,
    hasFanControl,
    hasGpuSensor,
} from "../../services/laptop"
import { exists } from "../../lib/util"
import { backlights } from "../../services/system"
import { ChipsRow, Flow, Section, SwitchRow, TextRow, Texts } from "./common"

const [monitors, setMonitors] = createState<{ name: string; modes: string[] }[]>([])

/** Screens can be plugged in at any time, so this runs whenever the window opens. */
export const refreshMonitors = () => void monitorModes().then(setMonitors)

function Found({ label, value }: { label: string; value: string }) {
    return (
        <box spacing={12}>
            <label class="hint" label={label} widthChars={14} xalign={0} />
            <label label={value} xalign={0} wrap hexpand />
        </box>
    )
}

function PresetOptions() {
    const { presets } = settings
    const screen = createComputed(
        () =>
            monitors().find((m) => m.name === presets.monitor()) ??
            monitors().find((m) => /^(eDP|LVDS|DSI)/.test(m.name)) ??
            monitors()[0],
    )
    const picker = (title: string, option: typeof presets.monitor, choices: () => string[]) => (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={6} visible={presets.changeRefresh.get}>
            <Texts title={title} />
            <Flow items={createComputed(() => ["", ...choices()])} perLine={5}>
                {(id) => (
                    <button class={option.get((v) => `chip ${v === id ? "active" : ""}`)} onClicked={() => option.set(id)}>
                        <label label={id ? id.replace(/@(\d+).*/, " · $1 Hz") : "Automatic"} />
                    </button>
                )}
            </Flow>
        </box>
    )
    const modes = () => (screen()?.modes ?? []).slice(0, 12)
    return (
        <Section title="Gaming and Battery modes">
            <SwitchRow title="Fans at full speed while gaming" option={presets.maxFans} visible={hasFanControl} />
            <SwitchRow title="Switch the power profile" option={presets.changePower} />
            <SwitchRow title="Turn off blur, shadows and animations" option={presets.changeEffects} />
            <SwitchRow title="Change the refresh rate" option={presets.changeRefresh} />
            {picker("Screen", presets.monitor, () => monitors().map((m) => m.name))}
            {picker("While gaming and normally", presets.highRefresh, modes)}
            {picker("On battery", presets.lowRefresh, modes)}
        </Section>
    )
}

export default function DevicePage() {
    const { hardware } = settings
    const fans = createComputed(() => {
        if (!hasFanControl()) return fanCount ? `${fanCount}, speed can only be read` : "None found"
        return fanWritable() ? `${fanCount || 1}, can be controlled` : "Found, but needs the udev rule from the README"
    })
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
            <Section title="Found on this PC">
                <Found label="Model" value={detectedModel} />
                <box spacing={12}>
                    <label class="hint" label="Fans" widthChars={14} xalign={0} />
                    <label label={fans} xalign={0} hexpand />
                </box>
                <Found label="GPU temperature" value={hasGpuSensor ? "Yes" : "No"} />
                <box spacing={12}>
                    <label class="hint" label="GPU switching" widthChars={14} xalign={0} />
                    <label label={canSwitchGpu((c) => (c ? "Yes" : "No"))} xalign={0} hexpand />
                </box>
                <Found label="Backlight" value={backlights.join(", ") || "None"} />
            </Section>
            <Section title="Controls in the sidebar">
                <SwitchRow title="Show the card" option={hardware.showCard} />
                <TextRow title="Name" option={hardware.name} placeholder={detectedModel} />
                <SwitchRow title="Temperatures and fan speed" option={hardware.showSensors} />
                <SwitchRow title="Fan buttons" option={hardware.showFans} visible={hasFanControl} />
                <SwitchRow title="GPU mode" option={hardware.showGpu} visible={canSwitchGpu} />
            </Section>
            <PresetOptions />
            <Section title="Advanced">
                {backlights.length > 1 && (
                    <ChipsRow
                        title="Backlight"
                        hint="Used after the shell restarts"
                        option={hardware.backlight}
                        options={[{ id: "", label: "Automatic" }, ...backlights.map((b) => ({ id: b, label: b }))]}
                    />
                )}
                <TextRow
                    title="Fan control file"
                    hint="For laptops that aren't detected"
                    width={38}
                    option={hardware.fanPath}
                    placeholder={detectedFanPath || "/sys/class/hwmon/hwmon3/pwm1_enable"}
                    parse={(text) => {
                        const path = text.trim()
                        return path === "" || (path.startsWith("/sys/") && exists(path)) ? path : null
                    }}
                />
                <TextRow
                    title="Value for automatic"
                    width={6}
                    option={hardware.fanAuto}
                    parse={(t) => (/^\d{1,3}$/.test(t.trim()) ? t.trim() : null)}
                />
                <TextRow
                    title="Value for full speed"
                    width={6}
                    option={hardware.fanMax}
                    parse={(t) => (/^\d{1,3}$/.test(t.trim()) ? t.trim() : null)}
                />
            </Section>
        </box>
    )
}
