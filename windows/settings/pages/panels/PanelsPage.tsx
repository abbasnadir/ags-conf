// Customize > Panels.
import { createComputed } from "gnim"
import { parseTime } from "../../../../shared/services/desktop/tasks"
import { batteryPresent } from "../../../../shared/services/devices/battery"
import { hasBacklight } from "../../../../shared/services/devices/brightness"
import { hasFanControl } from "../../../../shared/services/devices/fans"
import { canSwitchGpu } from "../../../../shared/services/devices/gpu"
import { detectedModel } from "../../../../shared/services/devices/hardware"
import { settings } from "../../../../shared/settings/options"
import { BUTTONS, SECTIONS, SLIDERS, TOGGLES } from "../../../../shared/settings/sidebar-parts"
import { goTo } from "../../nav"
import { ChoiceRow, percent, SliderRow, SwitchRow, TextRow } from "../../rows/controls"
import { Disclosure, LinkRow, Page, Section } from "../../rows/layout"
import { OrderRows } from "../../rows/lists"

const px = (v: number) => `${v} px`

function SidebarSection() {
    const { sidebar } = settings
    return (
        <Section title="Sidebar">
            <Disclosure title="Parts" hint="From top to bottom">
                <OrderRows option={sidebar.sections} parts={SECTIONS} />
            </Disclosure>
            <Disclosure title="Quick buttons" hint="The round ones">
                <OrderRows option={sidebar.toggles} parts={TOGGLES.filter((t) => t.id !== "saver" || batteryPresent.peek())} />
            </Disclosure>
            <Disclosure title="Buttons at the top">
                <OrderRows option={sidebar.buttons} parts={BUTTONS} />
            </Disclosure>
            <Disclosure title="Sliders">
                <OrderRows option={sidebar.sliders} parts={SLIDERS.filter((s) => s.id !== "brightness" || hasBacklight)} />
            </Disclosure>
            <ChoiceRow
                title="Side of the screen"
                option={sidebar.side}
                options={[
                    { id: "left", label: "Left" },
                    { id: "right", label: "Right" },
                ]}
            />
            <SliderRow title="Width" option={sidebar.width} min={400} max={600} step={10} format={px} />
        </Section>
    )
}

function CalendarSection() {
    const { tasks } = settings
    return (
        <Section folded title="Calendar and reminders">
            <TextRow
                title="Remind of tasks without a time at"
                hint="Empty for no reminder"
                width={8}
                option={tasks.remindAt}
                parse={(text) => (text.trim() ? parseTime(text) : "")}
            />
            <SwitchRow title="Play a sound" option={tasks.sound} />
            <ChoiceRow
                title="Weeks start on"
                option={tasks.weekStart}
                options={[
                    { id: "auto", label: "Automatic" },
                    { id: "monday", label: "Monday" },
                    { id: "sunday", label: "Sunday" },
                    { id: "saturday", label: "Saturday" },
                ]}
            />
        </Section>
    )
}

function MusicSection() {
    const { media } = settings
    const round = media.style.get((s) => s === "round")
    return (
        <Section folded title="Music player">
            <ChoiceRow
                title="Style"
                option={media.style}
                options={[
                    { id: "round", label: "Round" },
                    { id: "card", label: "Card" },
                ]}
            />
            <ChoiceRow
                title="Around the cover"
                hint="Moves with the music"
                option={media.waves}
                options={[
                    { id: "waves", label: "Waves" },
                    { id: "bars", label: "Bars" },
                    { id: "off", label: "Nothing" },
                ]}
                visible={round}
            />
            <SliderRow title="Size of the cover" option={media.coverSize} min={120} max={280} step={10} format={px} visible={round} />
        </Section>
    )
}

function PerformanceSection() {
    const { hardware } = settings
    return (
        <Section folded title="Performance card" hint="Part of the sidebar">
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
    )
}

function AiSection() {
    const { look } = settings.ai
    return (
        <Section folded title="AI chat" hint="Keys and models are in the chat itself">
            <SliderRow title="Text size" option={look.fontScale} min={0.8} max={1.5} step={0.05} format={percent} />
            <LinkRow title="Color, opacity and picture" onClicked={() => goTo("backgrounds/ai")} />
        </Section>
    )
}

export default function PanelsPage() {
    return (
        <Page title="Panels">
            <SidebarSection />
            <PerformanceSection />
            <CalendarSection />
            <MusicSection />
            <AiSection />
        </Page>
    )
}
