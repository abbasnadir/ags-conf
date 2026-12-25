// The sidebar window: its sections and its pages. To add a section: docs/adding-features.md
import { Gtk } from "ags/gtk4"
import { settings } from "../shared/settings/options"
import { animated } from "../shared/settings/animations"
import { Popup } from "../shared/ui/Popup"
import { Arranged } from "./Arranged"
import { Connections } from "./Connections"
import { Header } from "./Header"
import { Tabs } from "./Tabs"
import AudioPage from "./audio/AudioPage"
import BluetoothPage from "./bluetooth/BluetoothPage"
import { resetCalendar } from "./calendar/dates"
import { Media } from "./media/Media"
import { page, setPage, setTab } from "./navigation"
import PerformanceCard, { setPerformanceExpanded } from "./performance/PerformanceCard"
import { QuickToggles } from "./quick-toggles/QuickToggles"
import { Sliders } from "./sliders/Sliders"
import WifiPage from "./wifi/WifiPage"

/** Every section. Their order and which ones show is up to Customize > Panels. */
const SECTION_WIDGETS: Record<string, () => JSX.Element> = {
    connections: Connections,
    toggles: QuickToggles,
    sliders: Sliders,
    media: Media,
    performance: PerformanceCard,
    tabs: Tabs,
}

function MainPage() {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={10} vexpand>
            <Header />
            <Arranged option={settings.sidebar.sections} parts={SECTION_WIDGETS} spacing={10} vertical vexpand />
        </box>
    )
}

export default function Sidebar() {
    const back = () => setPage("main")
    return (
        <Popup
            name="sidebar"
            layout={settings.sidebar.side.get}
            onOpen={(arg) => {
                setPage("main")
                resetCalendar()
                setPerformanceExpanded(arg === "laptop")
                if (arg === "calendar" || arg === "notifications") setTab(arg)
                else if (arg === "wifi" || arg === "bluetooth" || arg === "audio") setPage(arg)
            }}
        >
            <box class="sidebar" orientation={Gtk.Orientation.VERTICAL} widthRequest={settings.sidebar.width.get} vexpand>
                <stack
                    vexpand
                    transitionType={Gtk.StackTransitionType.SLIDE_LEFT_RIGHT}
                    transitionDuration={animated(200)}
                    visibleChildName={page}
                >
                    <box $type="named" name="main" vexpand>
                        <MainPage />
                    </box>
                    <box $type="named" name="wifi" vexpand>
                        <WifiPage onBack={back} />
                    </box>
                    <box $type="named" name="bluetooth" vexpand>
                        <BluetoothPage onBack={back} />
                    </box>
                    <box $type="named" name="audio" vexpand>
                        <AudioPage onBack={back} />
                    </box>
                </stack>
            </box>
        </Popup>
    )
}
