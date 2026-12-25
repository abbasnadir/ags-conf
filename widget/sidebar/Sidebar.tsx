import { Gtk } from "ags/gtk4"
import AstalNotifd from "gi://AstalNotifd"
import { createState, For, Accessor, With } from "gnim"
import { clamp, firstName } from "../../shared/lib/util"
import { activePlayer } from "../../shared/services/desktop/media"
import { clearAll, dnd, notifications, setDnd } from "../../shared/services/desktop/notifications"
import { colorPicker, screenshot } from "../../shared/services/desktop/screenshot"
import { uptime } from "../../shared/services/desktop/uptime"
import {
    micMuted,
    microphone,
    micVolume,
    speaker,
    speakerIcon,
    speakerVolume,
    toggleMute,
} from "../../shared/services/devices/audio"
import { bluetooth, btIcon, btLabel, btPowered } from "../../shared/services/devices/bluetooth"
import { brightness, hasBacklight, setBrightness } from "../../shared/services/devices/brightness"
import { networkIcon, networkLabel, networkState, setWifiEnabled } from "../../shared/services/devices/network"
import { toggleMode } from "../../shared/services/look/theme"
import { closePopup, openPopup } from "../../shared/services/popups"
import { caffeine, setCaffeineEnabled } from "../../shared/services/power/caffeine"
import { nightLight, setNightLightEnabled } from "../../shared/services/power/night-light"
import { applyPreset, preset } from "../../shared/services/power/presets"
import { lock, showAi } from "../../shared/services/windows"
import { settings } from "../../shared/settings/options"
import { BUTTONS } from "../../shared/settings/sidebar-parts"
import { Option } from "../../shared/settings/store"
import { Icon } from "../../shared/ui/Icon"
import NotificationCard from "../../shared/ui/NotificationCard"
import { Popup } from "../../shared/ui/Popup"
import { PlayerCard } from "../../shared/ui/player/PlayerCard"
import AudioPage from "./AudioPage"
import BluetoothPage from "./BluetoothPage"
import CalendarTab, { resetCalendar } from "./Calendar"
import LaptopCard, { setLaptopExpanded } from "./LaptopCard"
import WifiPage from "./WifiPage"
import { RoundToggle, Tile } from "./common"

type Page = "main" | "wifi" | "bluetooth" | "audio"
type Tab = "notifications" | "calendar"

const [page, setPage] = createState<Page>("main")
const [tab, setTab] = createState<Tab>("notifications")

/** Builds the parts of a list setting, in order. Unknown names are skipped. */
function Arranged({ option, parts, spacing = 6, vertical = false, ...props }: {
    option: Option<string[]>
    parts: Record<string, () => JSX.Element>
    spacing?: number
    vertical?: boolean
    homogeneous?: boolean
    vexpand?: boolean
    class?: string
}) {
    return (
        <box
            spacing={spacing}
            orientation={vertical ? Gtk.Orientation.VERTICAL : Gtk.Orientation.HORIZONTAL}
            visible={option.get((ids) => ids.some((id) => id in parts))}
            {...props}
        >
            <For each={option.get((ids) => ids.filter((id) => id in parts))}>{(id: string) => parts[id]()}</For>
        </box>
    )
}

function HeaderButton({ id, onClicked }: { id: string; onClicked: () => void }) {
    const { label, icon } = BUTTONS.find((b) => b.id === id)!
    return (
        <button class="icon-button" tooltipText={label} onClicked={onClicked}>
            <Icon name={icon} size={20} />
        </button>
    )
}

const BUTTON_ACTIONS: Record<string, () => void> = {
    screenshot: () => (closePopup("sidebar"), screenshot()),
    picker: () => (closePopup("sidebar"), colorPicker()),
    wallpaper: () => openPopup("wallpaper"),
    ai: () => (closePopup("sidebar"), showAi()),
    lock: () => (closePopup("sidebar"), lock()),
    settings: () => openPopup("settings"),
    power: () => openPopup("session"),
}

function Header() {
    const buttons = Object.fromEntries(
        Object.entries(BUTTON_ACTIONS).map(([id, run]) => [id, () => (<HeaderButton id={id} onClicked={run} />) as JSX.Element]),
    )
    return (
        <box class="sidebar-header" spacing={6}>
            <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                <label class="sidebar-greeting" label={`Hi, ${firstName()}`} halign={Gtk.Align.START} />
                <label class="sidebar-uptime" label={uptime((u) => `Up ${u}`)} halign={Gtk.Align.START} />
            </box>
            <Arranged option={settings.sidebar.buttons} parts={buttons} />
        </box>
    )
}

function Connections() {
    return (
        <box spacing={8} homogeneous>
            <Tile
                icon={networkIcon}
                title="Wi-Fi"
                subtitle={networkLabel}
                active={networkState((n) => n.wifi && n.enabled)}
                onToggle={() => setWifiEnabled(!networkState.peek().enabled)}
                onExpand={() => setPage("wifi")}
            />
            <Tile
                icon={btIcon}
                title="Bluetooth"
                subtitle={btLabel}
                active={btPowered}
                onToggle={() => {
                    const a = bluetooth.adapter
                    if (a) a.powered = !a.powered
                }}
                onExpand={() => setPage("bluetooth")}
            />
        </box>
    )
}

const presetToggle = (id: "gaming" | "saver", icon: string, tooltip: string) => () =>
    (
        <RoundToggle
            icon={icon}
            tooltip={tooltip}
            active={preset((p) => p === id)}
            onClicked={() => applyPreset(preset.peek() === id ? "none" : id)}
        />
    ) as JSX.Element

const TOGGLE_WIDGETS: Record<string, () => JSX.Element> = {
    dnd: () => (
        <RoundToggle
            icon={dnd((d) => (d ? "do_not_disturb_on" : "do_not_disturb_off"))}
            tooltip="Do not disturb"
            active={dnd}
            onClicked={() => setDnd(!dnd.peek())}
        />
    ),
    nightlight: () => (
        <RoundToggle
            icon="nightlight"
            tooltip="Night light"
            active={nightLight}
            onClicked={() => setNightLightEnabled(!nightLight.peek())}
        />
    ),
    caffeine: () => (
        <RoundToggle
            icon="coffee"
            tooltip="Keep awake"
            active={caffeine}
            onClicked={() => setCaffeineEnabled(!caffeine.peek())}
        />
    ),
    mic: () => (
        <RoundToggle
            icon={micMuted((m) => (m ? "mic_off" : "mic"))}
            tooltip="Microphone"
            active={micMuted((m) => !m)}
            onClicked={() => toggleMute(microphone.peek())}
        />
    ),
    dark: () => (
        <RoundToggle
            icon={settings.theme.mode.get((m) => (m === "dark" ? "dark_mode" : "light_mode"))}
            tooltip="Dark mode"
            active={settings.theme.mode.get((m) => m === "dark")}
            onClicked={toggleMode}
        />
    ),
    gaming: presetToggle("gaming", "sports_esports", "Gaming mode"),
    saver: presetToggle("saver", "energy_savings_leaf", "Battery mode"),
}

function SliderRow({
    icon,
    value,
    max = 1,
    onChange,
    onIcon,
    onExpand,
}: {
    icon: Accessor<string> | string
    value: Accessor<number>
    max?: number
    onChange: (v: number) => void
    onIcon?: () => void
    onExpand?: () => void
}) {
    return (
        <box class="slider-row" spacing={8}>
            <button class="icon-button" onClicked={() => onIcon?.()} sensitive={!!onIcon}>
                <Icon name={icon} size={20} />
            </button>
            <slider
                hexpand
                min={0}
                max={max}
                value={value}
                onChangeValue={(_s, _scroll, v) => onChange(clamp(v, 0, max))}
            />
            <label class="slider-value" widthChars={4} label={value((v) => `${Math.round(v * 100)}%`)} />
            {onExpand && (
                <button class="icon-button" onClicked={onExpand} tooltipText="Devices">
                    <Icon name="chevron_right" size={20} />
                </button>
            )}
        </box>
    )
}

const SLIDER_WIDGETS: Record<string, () => JSX.Element> = {
    volume: () => (
        <SliderRow
            icon={speakerIcon}
            value={speakerVolume}
            max={1.5}
            onChange={(v) => {
                const s = speaker.peek()
                if (s) s.volume = v
            }}
            onIcon={() => toggleMute(speaker.peek())}
            onExpand={() => setPage("audio")}
        />
    ),
    mic: () => (
        <SliderRow
            icon={micMuted((m) => (m ? "mic_off" : "mic"))}
            value={micVolume}
            onChange={(v) => {
                const m = microphone.peek()
                if (m) m.volume = v
            }}
            onIcon={() => toggleMute(microphone.peek())}
        />
    ),
    ...(hasBacklight && {
        brightness: () => (
            <SliderRow
                icon={brightness((b) => (b > 0.66 ? "brightness_high" : b > 0.33 ? "brightness_medium" : "brightness_low"))}
                value={brightness}
                onChange={setBrightness}
            />
        ),
    }),
}

function NotificationList() {
    const sorted = notifications((list) => [...list].sort((a, b) => b.time - a.time))
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8} vexpand>
            <box spacing={6}>
                <label class="section-label" label={notifications((n) => `${n.length} notification${n.length === 1 ? "" : "s"}`)} hexpand halign={Gtk.Align.START} />
                <button class="pill-button" onClicked={clearAll} sensitive={notifications((n) => n.length > 0)}>
                    <box spacing={4}>
                        <Icon name="clear_all" size={16} />
                        <label label="Clear" />
                    </box>
                </button>
            </box>
            <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={6}>
                    <box
                        class="empty-state"
                        orientation={Gtk.Orientation.VERTICAL}
                        spacing={6}
                        vexpand
                        valign={Gtk.Align.CENTER}
                        visible={notifications((n) => n.length === 0)}
                    >
                        <Icon name="notifications_paused" size={48} class="dim" />
                        <label class="dim" label="All caught up" />
                    </box>
                    <For each={sorted}>
                        {(n: AstalNotifd.Notification) => <NotificationCard n={n} />}
                    </For>
                </box>
            </scrolledwindow>
        </box>
    )
}

function Tabs() {
    return (
        <box class="card tabs-card" orientation={Gtk.Orientation.VERTICAL} spacing={8} vexpand>
            <box class="tab-bar" homogeneous>
                <button class={tab((t) => `tab ${t === "notifications" ? "active" : ""}`)} onClicked={() => setTab("notifications")}>
                    <box spacing={6} halign={Gtk.Align.CENTER}>
                        <Icon name="notifications" size={18} />
                        <label label="Notifications" />
                    </box>
                </button>
                <button class={tab((t) => `tab ${t === "calendar" ? "active" : ""}`)} onClicked={() => setTab("calendar")}>
                    <box spacing={6} halign={Gtk.Align.CENTER}>
                        <Icon name="calendar_month" size={18} />
                        <label label="Calendar" />
                    </box>
                </button>
            </box>
            <stack
                vexpand
                transitionType={Gtk.StackTransitionType.SLIDE_LEFT_RIGHT}
                transitionDuration={180}
                visibleChildName={tab}
            >
                <box $type="named" name="notifications" vexpand>
                    <NotificationList />
                </box>
                <box $type="named" name="calendar" vexpand>
                    <CalendarTab />
                </box>
            </stack>
        </box>
    )
}

const SECTION_WIDGETS: Record<string, () => JSX.Element> = {
    connections: Connections,
    toggles: () => <Arranged class="round-toggles" option={settings.sidebar.toggles} parts={TOGGLE_WIDGETS} spacing={8} homogeneous />,
    sliders: () => <Arranged class="card sliders" option={settings.sidebar.sliders} parts={SLIDER_WIDGETS} spacing={2} vertical />,
    media: () => (
        <box class="card sidebar-media" visible={activePlayer((p) => p !== null)}>
            <With value={activePlayer}>{(p) => p && <PlayerCard p={p} popup="sidebar" />}</With>
        </box>
    ),
    performance: LaptopCard,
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
                if (arg === "calendar" || arg === "notifications") setTab(arg)
                else if (arg === "wifi" || arg === "bluetooth" || arg === "audio") setPage(arg)
                else if (arg === "laptop") setLaptopExpanded(true)
            }}
        >
            <box class="sidebar" orientation={Gtk.Orientation.VERTICAL} widthRequest={settings.sidebar.width.get} vexpand>
                <stack
                    vexpand
                    transitionType={Gtk.StackTransitionType.SLIDE_LEFT_RIGHT}
                    transitionDuration={200}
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
