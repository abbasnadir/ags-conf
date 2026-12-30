// What the gaming and the battery mode change.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState } from "gnim"
import { monitorModes } from "../../../../shared/lib/hyprland"
import { hasFanControl } from "../../../../shared/services/devices/fans"
import { profileChoices } from "../../../../shared/services/devices/power-profile"
import { settings } from "../../../../shared/settings/options"
import { Flow } from "../../../../shared/ui/Flow"
import { SwitchRow } from "../../rows/controls"
import { Disclosure, Section, Texts } from "../../rows/layout"

const [monitors, setMonitors] = createState<{ name: string; modes: string[] }[]>([])

/** Screens can be plugged in at any time, so this runs whenever the window opens. */
export const refreshMonitors = () => void monitorModes().then(setMonitors)

export function Modes() {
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
                        <label label={id ? id.replace(/@(\d+).*/, " · $1 Hz") : "Default"} />
                    </button>
                )}
            </Flow>
        </box>
    )
    return (
        <Section folded title="Gaming and Battery modes" hint="You can choose what the Gaming and Battery buttons in the sidebar change.">
            <SwitchRow title="Fans at full speed while gaming" option={presets.maxFans} visible={hasFanControl} />
            <SwitchRow title="Switch the power profile" option={presets.changePower} visible={profileChoices.length > 1} />
            <SwitchRow title="Turn off blur, shadows and animations" option={presets.changeEffects} />
            <SwitchRow title="Change the refresh rate" option={presets.changeRefresh} visible={canSwitch} />
            <Disclosure
                title="Refresh rates"
                hint="If you don't choose one, Gaming uses the fastest rate and Battery the slowest."
                visible={createComputed(() => canSwitch() && presets.changeRefresh())}
            >
                {picker("Screen", presets.monitor, monitors((m) => m.map((x) => x.name)))}
                {picker("Normal and Gaming", presets.highRefresh, modes)}
                {picker("Battery", presets.lowRefresh, modes)}
            </Disclosure>
        </Section>
    )
}
