// Customize > Panels.
import { parseTime } from "../../../shared/services/desktop/tasks"
import { batteryPresent } from "../../../shared/services/devices/battery"
import { hasBacklight } from "../../../shared/services/devices/brightness"
import { settings } from "../../../shared/settings/options"
import { BUTTONS, SECTIONS, SLIDERS, TOGGLES } from "../../../shared/settings/sidebar-parts"
import { field } from "../../../shared/settings/store"
import { ColorRow } from "../rows/ColorRow"
import { ImageRow } from "../rows/ImageRow"
import { ChoiceRow, percent, SliderRow, SwitchRow, TextRow } from "../rows/controls"
import { Disclosure, Page, Section } from "../rows/layout"
import { OrderRows } from "../rows/lists"

const px = (v: number) => `${v} px`

function SidebarSection() {
    const { sidebar } = settings
    return (
        <Section title="Sidebar">
            <Disclosure title="Arrange it" hint="What it shows, from top to bottom">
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
        <Section title="Calendar and reminders">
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
        <Section title="Music player" hint="Works with every app that supports media keys">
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

function AiSection() {
    const { look } = settings.ai
    return (
        <Section title="AI chat" hint="It stays on top of other windows, so it has a look of its own">
            <SliderRow title="Opacity" option={look.opacity} min={0.4} max={1} step={0.01} format={percent} />
            <SwitchRow title="Blur what's behind it" hint="Shows once the opacity is below 100%, and makes text easier to read" option={look.blur} />
            <ColorRow title="Background" option={look.background} />
            <ImageRow
                title="Background picture"
                image={field(settings.theme.pictures, "ai", "image", "")}
                strength={field(settings.theme.pictures, "ai", "strength", 0.5)}
            />
            <SliderRow title="Text size" option={look.fontScale} min={0.8} max={1.5} step={0.05} format={percent} />
            <SliderRow title="Rounded corners" option={look.radius} min={0} max={40} step={1} format={px} />
            <SwitchRow title="Border" option={look.border} />
        </Section>
    )
}

export default function PanelsPage() {
    return (
        <Page title="Panels" hint="Sidebar, calendar, music player and AI chat">
            <SidebarSection />
            <CalendarSection />
            <MusicSection />
            <AiSection />
        </Page>
    )
}
