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
import { ScopeButton } from "../../rows/ScopeButton"
import { WebSearch } from "./WebSearch"

/** The windows on the page, in order */
export const windowScreens: Surface[] = ["all", "overview", "media", "notifications", "ai", "osd", "session", "shortcuts", "settings"]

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
        <Section title="Player" end={(<ScopeButton id="media" />) as JSX.Element}>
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
                hint="Urgent notifications stay until you close them."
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
                    onClicked={() => notify("This is a notification", "You can keep it open by moving the mouse over it.")}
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
        <Section title="Text" hint="You can find more options in the settings of the chat.">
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
            hint={id === "all" ? "Your changes here apply to every window and the sidebar." : undefined}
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
