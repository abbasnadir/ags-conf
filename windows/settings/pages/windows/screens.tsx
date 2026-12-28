// Screens of the windows: their own options, then the background.
import { Gtk } from "ags/gtk4"
import { notify } from "../../../../shared/services/desktop/notifications"
import { openPopup } from "../../../../shared/services/popups"
import { POWER_ACTIONS } from "../../../../shared/services/power/actions"
import { sleepKinds } from "../../../../shared/services/power/buttons"
import { settings } from "../../../../shared/settings/options"
import { surfaceInfo } from "../../../../shared/settings/surfaces"
import { Surface } from "../../../../shared/settings/types"
import { goBack } from "../../nav"
import { SurfaceButtons, SurfaceRows } from "../../rows/SurfaceRows"
import { ChipsRow, ChoiceRow, percent, px, seconds, SliderRow } from "../../rows/controls"
import { Block, Page, Row, Section } from "../../rows/layout"
import { OrderRows } from "../../rows/lists"
import { WebSearch } from "./WebSearch"

/** The windows on the page, in order, with a few words about each */
export const WINDOWS: Partial<Record<Surface, string>> = {
    all: "Color, opacity and shape of all of them, and of the sidebar",
    overview: "Size, web search, background",
    media: "Style, waves, background",
    notifications: "Place, time, background",
    ai: "Text size, blur, background, messages",
    osd: "Place, time, background",
    session: "Its buttons",
    shortcuts: "Background",
    settings: "Background of this window",
}
export const windowScreens = Object.keys(WINDOWS)

function Overview() {
    return (
        <Section title="Workspaces and search">
            <SliderRow title="Size of the workspaces" option={settings.overview.scale} min={0.4} max={1} step={0.05} format={percent} />
            <WebSearch />
        </Section>
    )
}

function Media() {
    const { media } = settings
    const round = media.style.get((s) => s === "round")
    return (
        <Section title="Player">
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
                    { id: "off", label: "None" },
                ]}
                visible={round}
            />
            <SliderRow title="Size of the cover" option={media.coverSize} min={120} max={280} step={10} format={px} visible={round} />
        </Section>
    )
}

function Notifications() {
    const { notifications } = settings
    return (
        <Section title="Place and time">
            <ChipsRow
                title="Place"
                option={notifications.position}
                options={[
                    { id: "top-left", label: "Top left" },
                    { id: "top", label: "Top" },
                    { id: "top-right", label: "Top right" },
                    { id: "bottom-left", label: "Bottom left" },
                    { id: "bottom", label: "Bottom" },
                    { id: "bottom-right", label: "Bottom right" },
                ]}
            />
            <SliderRow
                title="Stay for"
                hint="Urgent ones stay until you close them"
                option={notifications.timeout}
                min={2000}
                max={20000}
                step={500}
                format={seconds}
            />
            <Row title="Try it">
                <button
                    class="pill-button"
                    valign={Gtk.Align.CENTER}
                    onClicked={() => notify("This is a notification", "Move the mouse over it and it stays.")}
                >
                    <label label="Send one" />
                </button>
            </Row>
        </Section>
    )
}

function VolumeDisplay() {
    const { osd } = settings
    return (
        <Section title="Place and time">
            <ChoiceRow
                title="Place"
                option={osd.position}
                options={[
                    { id: "top", label: "Top" },
                    { id: "bottom", label: "Bottom" },
                ]}
            />
            <SliderRow title="Stays for" option={osd.timeout} min={500} max={5000} step={250} format={seconds} />
        </Section>
    )
}

function PowerMenu() {
    const canHibernate = sleepKinds.peek().includes("hibernate")
    return (
        <Section title="Buttons">
            <Block>
                <OrderRows option={settings.power.menu} parts={POWER_ACTIONS.filter((a) => a.id !== "hibernate" || canHibernate)} />
            </Block>
            <Row title="See how it looks">
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => openPopup("session")}>
                    <label label="Open" />
                </button>
            </Row>
        </Section>
    )
}

function AiChat() {
    return (
        <Section title="Text" hint="Keys, models and thoughts are in the settings of the chat itself">
            <SliderRow title="Text size" option={settings.ai.look.fontScale} min={0.8} max={1.5} step={0.05} format={percent} />
        </Section>
    )
}

const OPTIONS: Partial<Record<Surface, () => JSX.Element>> = {
    overview: Overview,
    media: Media,
    notifications: Notifications,
    ai: AiChat,
    osd: VolumeDisplay,
    session: PowerMenu,
}

/** Parts of a window with a background of their own */
const PARTS: Partial<Record<Surface, Surface[]>> = { ai: ["question", "answer", "prompt"] }

export function WindowScreen({ id }: { id: Surface }) {
    const { label, icon } = surfaceInfo(id)
    const options = OPTIONS[id]
    const parts = PARTS[id] ?? []
    return (
        <Page
            title={label}
            icon={icon}
            hint={id === "all" ? "Changing something here changes it for every window" : undefined}
            onBack={goBack}
            end={(<SurfaceButtons ids={[id, ...parts]} />) as JSX.Element}
        >
            {!!options && options()}
            <SurfaceRows id={id} name={id === "session" ? "Buttons" : undefined} />
            {parts.map((part) => (
                <SurfaceRows id={part} name={surfaceInfo(part).label} folded />
            ))}
        </Page>
    )
}
