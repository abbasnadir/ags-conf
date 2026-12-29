// Customize > Power.
import { createComputed, Accessor } from "gnim"
import { currentTool } from "../../../../shared/lib/tools"
import { batteryPresent } from "../../../../shared/services/devices/battery"
import { hasHistory } from "../../../../shared/services/desktop/clipboard-history"
import { canLock } from "../../../../shared/services/power/can-lock"
import { lidSwitch, sleepKinds } from "../../../../shared/services/power/buttons"
import { otherRunning } from "../../../../shared/services/power/idle"
import { settings } from "../../../../shared/settings/options"
import { Option } from "../../../../shared/settings/store"
import { ButtonAction, SleepKind } from "../../../../shared/settings/types"
import { Flow } from "../../../../shared/ui/Flow"
import { goOn } from "../../nav"
import { Chips, SliderRow, SwitchRow } from "../../rows/controls"
import { Block, Disclosure, LinkRow, Page, Section } from "../../rows/layout"
import { Modes } from "./Modes"

const minutes = (v: number) => (v ? `${v} min` : "Never")

const SLEEP_KINDS: Record<SleepKind, string> = {
    "suspend": "Suspend",
    "suspend-then-hibernate": "Suspend, later hibernate",
    "hybrid-sleep": "Suspend, saved to disk",
    "hibernate": "Hibernate",
}

const BUTTON_ACTIONS: { id: ButtonAction; label: string }[] = [
    { id: "system", label: "Default" },
    { id: "menu", label: "Power menu" },
    { id: "sleep", label: "Sleep" },
    { id: "lock", label: "Lock" },
    { id: "screen-off", label: "Screen off" },
    { id: "poweroff", label: "Shut down" },
    { id: "none", label: "None" },
]

function Idle() {
    const { idle } = settings
    const on = idle.enabled.get
    // Looked up again every time the switch changes, so it can be installed meanwhile.
    const installed = on(() => currentTool("idle") !== null)
    return (
        <Section title="When nobody uses the PC" hint="The coffee cup in the sidebar pauses all of this">
            <SwitchRow title="Lock and switch off by itself" option={idle.enabled} />
            <Block
                title="Not working yet: hypridle is missing"
                hint="Install hypridle or swayidle with your package manager, then turn this off and on again."
                visible={createComputed(() => on() && !installed())}
            />
            <Block
                title="Another idle program is already running"
                hint="Stop your own hypridle or swayidle, or keep using it and turn this off."
                visible={createComputed(() => on() && otherRunning())}
            />
            <SliderRow title="Lock after" option={idle.lock} min={0} max={60} step={1} format={minutes} visible={createComputed(() => on() && canLock())} />
            <SliderRow title="Turn the screen off after" option={idle.screenOff} min={0} max={60} step={1} format={minutes} visible={on} />
            <SliderRow
                title={batteryPresent.peek() ? "Sleep after, plugged in" : "Sleep after"}
                option={idle.sleep}
                min={0}
                max={120}
                step={5}
                format={minutes}
                visible={on}
            />
            <SliderRow
                title="Sleep after, on battery"
                option={idle.sleepOnBattery}
                min={0}
                max={120}
                step={5}
                format={minutes}
                visible={createComputed(() => on() && batteryPresent())}
            />
            <SwitchRow title="Also while music or a video plays" option={idle.whilePlaying} visible={on} />
        </Section>
    )
}

function ButtonRow({ title, hint, option, visible }: { title: string; hint?: string; option: Option<ButtonAction>; visible?: Accessor<boolean> }) {
    const label = option.get((v) => BUTTON_ACTIONS.find((a) => a.id === v)?.label ?? v)
    return (
        <Disclosure title={title} hint={hint} visible={visible} end={(<label class="row-value" label={label} />) as JSX.Element}>
            <Chips option={option as Option<string>} options={BUTTON_ACTIONS.filter((a) => a.id !== "lock" || canLock.peek())} />
        </Disclosure>
    )
}

export default function PowerPage() {
    const { power } = settings
    return (
        <Page title="Power">
            <Idle />
            <Section title="Sleep and buttons">
                <Block
                    title="Sleep means"
                    hint="Hibernating saves everything to the disk and uses no power, but takes longer. Try another one if this PC doesn't wake up properly."
                    visible={sleepKinds((k) => k.length > 1)}
                >
                    <Flow items={sleepKinds} perLine={4}>
                        {(id) => (
                            <button
                                class={power.sleep.get((v) => `chip ${v === id ? "active" : ""}`)}
                                onClicked={() => power.sleep.set(id as SleepKind)}
                            >
                                <label label={SLEEP_KINDS[id as SleepKind]} />
                            </button>
                        )}
                    </Flow>
                </Block>
                <ButtonRow title="Power button" option={power.powerButton} />
                <ButtonRow
                    title="Closing the lid"
                    hint="Nothing happens while another screen is connected"
                    option={power.lid}
                    visible={lidSwitch((name) => name !== "")}
                />
                <ButtonRow title="Sleep key" option={power.sleepButton} />
            </Section>
            <Modes />
            {hasHistory && (
                <Section title="Logging out">
                    <SwitchRow
                        title="Forget what you copied"
                        hint="Clears the clipboard history of the launcher, also when the PC restarts or shuts down"
                        option={settings.forgetCopied}
                    />
                </Section>
            )}
            <Section>
                <LinkRow title="Lock screen" hint="How it looks, and logging in" icon="lock" onClicked={() => goOn("lock")} />
                <LinkRow title="Power menu" hint="Its buttons and their look" icon="power_settings_new" onClicked={() => goOn("windows/session")} />
            </Section>
        </Page>
    )
}
