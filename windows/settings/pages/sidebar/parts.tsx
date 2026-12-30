// Screens of the parts of the sidebar.
import { parseTime } from "../../../../shared/services/desktop/tasks"
import { batteryPresent } from "../../../../shared/services/devices/battery"
import { hasBacklight } from "../../../../shared/services/devices/brightness"
import { hasCoolerControl, hasFanControl } from "../../../../shared/services/devices/fans"
import { canSwitchGpu } from "../../../../shared/services/devices/gpu"
import { detectedModel } from "../../../../shared/services/devices/hardware"
import { settings } from "../../../../shared/settings/options"
import { BUTTONS, SECTIONS, SLIDERS, TOGGLES } from "../../../../shared/settings/sidebar-parts"
import { surfaceInfo } from "../../../../shared/settings/surfaces"
import { Surface } from "../../../../shared/settings/types"
import { goBack, goOn } from "../../nav"
import { SurfaceButtons, SurfaceRows } from "../../rows/SurfaceRows"
import { ChoiceRow, SliderRow, SwitchRow, TextRow } from "../../rows/controls"
import { Block, LinkRow, Page, Section } from "../../rows/layout"
import { OrderRows } from "../../rows/lists"

const { sidebar, hardware, tasks, nightLight } = settings

/** What each part has besides its background */
const OPTIONS: Record<string, () => JSX.Element> = {
    buttons: () => (
        <Section title="Buttons">
            <Block>
                <OrderRows option={sidebar.buttons} parts={BUTTONS} />
            </Block>
        </Section>
    ),
    toggles: () => (
        <Section title="Buttons">
            <Block>
                <OrderRows option={sidebar.toggles} parts={TOGGLES.filter((t) => t.id !== "saver" || batteryPresent.peek())} />
            </Block>
            <SliderRow
                title="Warmth of the night light"
                hint="A lower value makes your screen warmer."
                option={nightLight.temperature}
                min={2000}
                max={6000}
                step={100}
                format={(v) => `${v} K`}
            />
        </Section>
    ),
    sliders: () => (
        <Section title="Sliders">
            <Block>
                <OrderRows option={sidebar.sliders} parts={SLIDERS.filter((s) => s.id !== "brightness" || hasBacklight)} />
            </Block>
        </Section>
    ),
    media: () => (
        <Section>
            <LinkRow title="Window of the music player" onClicked={() => goOn("windows/media")} />
        </Section>
    ),
    performance: () => (
        <Section title="Content">
            <SwitchRow title="Temperatures and fan speed" option={hardware.showSensors} />
            <SwitchRow title="Fan buttons" option={hardware.showFans} visible={hasFanControl((can) => can || hasCoolerControl)} />
            <SwitchRow title="GPU mode" option={hardware.showGpu} visible={canSwitchGpu} />
            <TextRow title="Name" option={hardware.name} placeholder={detectedModel} />
        </Section>
    ),
    tabs: () => (
        <Section title="Calendar and reminders">
            <TextRow
                title="Remind of tasks without a time at"
                hint="Leave this empty if you don't want a reminder."
                width={8}
                option={tasks.remindAt}
                parse={(text) => (text.trim() ? parseTime(text) : "")}
            />
            <SwitchRow title="Play a sound" option={tasks.sound} />
            <ChoiceRow
                title="Weeks start on"
                option={tasks.weekStart}
                options={[
                    { id: "auto", label: "Default" },
                    { id: "monday", label: "Monday" },
                    { id: "sunday", label: "Sunday" },
                    { id: "saturday", label: "Saturday" },
                ]}
            />
            <LinkRow title="Notifications on the screen" onClicked={() => goOn("windows/notifications")} />
        </Section>
    ),
}

const BACKGROUNDS: Record<string, Surface[]> = {
    connections: ["wifi", "bluetooth"],
    toggles: ["toggles"],
    sliders: ["sliders"],
    media: ["player"],
    performance: ["performance"],
    tabs: ["tabs"],
}

const PARTS = [{ id: "buttons", label: "Buttons at the top", icon: "more_horiz" }, ...SECTIONS]
export const sidebarScreens = PARTS.map((p) => p.id)

export function SidebarScreen({ id }: { id: string }) {
    const { label, icon } = PARTS.find((p) => p.id === id)!
    const surfaces = BACKGROUNDS[id] ?? []
    const options = OPTIONS[id]
    return (
        <Page
            title={label}
            icon={icon}
            onBack={goBack}
            end={surfaces.length ? ((<SurfaceButtons ids={surfaces} />) as JSX.Element) : undefined}
        >
            {!!options && options()}
            {surfaces.map((s) => (
                <SurfaceRows id={s} name={surfaces.length > 1 ? surfaceInfo(s).label : undefined} />
            ))}
        </Page>
    )
}
