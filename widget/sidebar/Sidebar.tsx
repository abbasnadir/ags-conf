import { Gtk } from "ags/gtk4"
import AstalNotifd from "gi://AstalNotifd"
import GLib from "gi://GLib"
import { Accessor, For, createState } from "gnim"
import { Popup, closePopup, openPopup } from "../../lib/popup"
import { Icon } from "../../lib/icons"
import { clamp } from "../../lib/util"
import { settings } from "../../lib/settings"
import { Tile, RoundToggle, SectionLabel } from "./common"
import WifiPage from "./WifiPage"
import BluetoothPage from "./BluetoothPage"
import AudioPage from "./AudioPage"
import LaptopCard, { setLaptopExpanded } from "./LaptopCard"
import NotificationCard from "../notifications/NotificationCard"
import * as status from "../../services/status"
import { notifications, dnd, setDnd, clearAll } from "../../services/notifications"
import {
    brightness,
    setBrightness,
    hasBacklight,
    nightLight,
    setNightLightEnabled,
    caffeine,
    setCaffeineEnabled,
    uptime,
    screenshot,
    colorPicker,
} from "../../services/system"
import { toggleMode } from "../../services/theme"

type TodoRow = { text: string; done: boolean; i: number }

type Page = "main" | "wifi" | "bluetooth" | "audio"
type Tab = "notifications" | "calendar"

const [page, setPage] = createState<Page>("main")
const [tab, setTab] = createState<Tab>("notifications")

function Header() {
    return (
        <box class="sidebar-header" spacing={6}>
            <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                <label class="sidebar-greeting" label={`Hi, ${GLibUser()}`} halign={Gtk.Align.START} />
                <label class="sidebar-uptime" label={uptime((u) => `Up ${u}`)} halign={Gtk.Align.START} />
            </box>
            <button class="icon-button" tooltipText="Screenshot (region)" onClicked={() => (closePopup("sidebar"), screenshot())}>
                <Icon name="screenshot_region" size={20} />
            </button>
            <button class="icon-button" tooltipText="Color picker" onClicked={() => (closePopup("sidebar"), colorPicker())}>
                <Icon name="colorize" size={20} />
            </button>
            <button class="icon-button" tooltipText="Wallpaper & theme" onClicked={() => openPopup("wallpaper")}>
                <Icon name="palette" size={20} />
            </button>
            <button class="icon-button" tooltipText="Customize" onClicked={() => openPopup("settings")}>
                <Icon name="tune" size={20} />
            </button>
            <button class="icon-button" tooltipText="Power" onClicked={() => openPopup("session")}>
                <Icon name="power_settings_new" size={20} />
            </button>
        </box>
    )
}

function GLibUser() {
    const name = GLib.get_real_name()
    return name && name !== "Unknown" ? name.split(" ")[0] : GLib.get_user_name()
}

function Toggles() {
    const darkMode = settings.theme.mode.get((m) => m === "dark")
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8}>
            <box spacing={8} homogeneous>
                <Tile
                    icon={status.networkIcon}
                    title="Wi-Fi"
                    subtitle={status.networkLabel}
                    active={status.wifiEnabled}
                    onToggle={() => {
                        const w = status.network.wifi
                        if (w) w.enabled = !w.enabled
                    }}
                    onExpand={() => setPage("wifi")}
                />
                <Tile
                    icon={status.btIcon}
                    title="Bluetooth"
                    subtitle={status.btLabel}
                    active={status.btPowered}
                    onToggle={() => {
                        const a = status.bluetooth.adapter
                        if (a) a.powered = !a.powered
                    }}
                    onExpand={() => setPage("bluetooth")}
                />
            </box>
            <box spacing={8} homogeneous class="round-toggles">
                <RoundToggle
                    icon={dnd((d) => (d ? "do_not_disturb_on" : "do_not_disturb_off"))}
                    tooltip="Do not disturb"
                    active={dnd}
                    onClicked={() => setDnd(!dnd.peek())}
                />
                <RoundToggle
                    icon="nightlight"
                    tooltip="Night light"
                    active={nightLight}
                    onClicked={() => setNightLightEnabled(!nightLight.peek())}
                />
                <RoundToggle
                    icon="coffee"
                    tooltip="Caffeine (keep awake)"
                    active={caffeine}
                    onClicked={() => setCaffeineEnabled(!caffeine.peek())}
                />
                <RoundToggle
                    icon={status.micMuted((m) => (m ? "mic_off" : "mic"))}
                    tooltip="Microphone"
                    active={status.micMuted((m) => !m)}
                    onClicked={() => status.toggleMute(status.microphone.peek())}
                />
                <RoundToggle
                    icon={darkMode((d) => (d ? "dark_mode" : "light_mode"))}
                    tooltip="Dark mode"
                    active={darkMode}
                    onClicked={toggleMode}
                />
            </box>
        </box>
    )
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

function Sliders() {
    return (
        <box class="card sliders" orientation={Gtk.Orientation.VERTICAL} spacing={2}>
            <SliderRow
                icon={status.speakerIcon}
                value={status.speakerVolume}
                max={1.5}
                onChange={(v) => {
                    const s = status.speaker.peek()
                    if (s) s.volume = v
                }}
                onIcon={() => status.toggleMute(status.speaker.peek())}
                onExpand={() => setPage("audio")}
            />
            <SliderRow
                icon={status.micMuted((m) => (m ? "mic_off" : "mic"))}
                value={status.micVolume}
                onChange={(v) => {
                    const m = status.microphone.peek()
                    if (m) m.volume = v
                }}
                onIcon={() => status.toggleMute(status.microphone.peek())}
            />
            {hasBacklight && (
                <SliderRow
                    icon={brightness((b) => (b > 0.66 ? "brightness_high" : b > 0.33 ? "brightness_medium" : "brightness_low"))}
                    value={brightness}
                    onChange={setBrightness}
                />
            )}
        </box>
    )
}

function NotificationList() {
    const sorted = notifications((list) => [...list].sort((a, b) => b.time - a.time))
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8} vexpand>
            <box spacing={6}>
                <label class="section-label" label={notifications((n) => `${n.length} notification${n.length === 1 ? "" : "s"}`)} hexpand halign={Gtk.Align.START} />
                <button class={dnd((d) => `pill-button ${d ? "primary" : ""}`)} onClicked={() => setDnd(!dnd.peek())}>
                    <box spacing={4}>
                        <Icon name="do_not_disturb_on" size={16} />
                        <label label="Silent" />
                    </box>
                </button>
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

function Todo() {
    const items = settings.todo.get
    let entry: Gtk.Entry
    const add = () => {
        const text = entry.text.trim()
        if (!text) return
        settings.todo.set([...settings.todo.peek(), { text, done: false }])
        entry.text = ""
    }
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={6} class="todo">
            <SectionLabel label="To do" />
            <box spacing={6}>
                <entry hexpand placeholderText="Add a task" $={(self) => (entry = self)} onActivate={add} />
                <button class="icon-button" onClicked={add}>
                    <Icon name="add" size={20} />
                </button>
            </box>
            <For each={items((list) => list.map((item, i) => ({ ...item, i })))} id={(t: TodoRow) => `${t.i}:${t.text}:${t.done}`}>
                {(t: TodoRow) => (
                    <box class={`todo-item ${t.done ? "done" : ""}`} spacing={8}>
                        <button
                            class="icon-button small"
                            onClicked={() => {
                                const list = [...settings.todo.peek()]
                                list[t.i] = { ...list[t.i], done: !list[t.i].done }
                                settings.todo.set(list)
                            }}
                        >
                            <Icon name={t.done ? "check_circle" : "radio_button_unchecked"} size={18} fill={t.done} />
                        </button>
                        <label label={t.text} hexpand halign={Gtk.Align.START} wrap xalign={0} />
                        <button
                            class="icon-button small"
                            onClicked={() => settings.todo.set(settings.todo.peek().filter((_, i) => i !== t.i))}
                        >
                            <Icon name="close" size={16} />
                        </button>
                    </box>
                )}
            </For>
        </box>
    )
}

function CalendarTab() {
    return (
        <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                <Gtk.Calendar class="calendar" showDayNames showHeading />
                <Todo />
            </box>
        </scrolledwindow>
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

function MainPage() {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={10} vexpand>
            <Header />
            <Toggles />
            <Sliders />
            <LaptopCard />
            <Tabs />
        </box>
    )
}

export default function Sidebar() {
    const back = () => setPage("main")
    return (
        <Popup
            name="sidebar"
            layout="right"
            onOpen={(arg) => {
                setPage("main")
                if (arg === "calendar" || arg === "notifications") setTab(arg)
                else if (arg === "wifi" || arg === "bluetooth" || arg === "audio") setPage(arg)
                else if (arg === "laptop") setLaptopExpanded(true)
            }}
        >
            <box class="sidebar" orientation={Gtk.Orientation.VERTICAL} widthRequest={420} vexpand>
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
