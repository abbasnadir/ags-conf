import { Gtk } from "ags/gtk4"
import { createState } from "gnim"
import { settings } from "../../lib/settings"
import { Icon } from "../../lib/icons"
import { Popup, closePopup, openPopup } from "../../lib/popup"
import { ChoiceRow, Section, SwitchRow } from "./common"
import DevicePage, { refreshMonitors } from "./DevicePage"
import LayoutPage, { clearSelection } from "./LayoutPage"
import ShortcutsPage from "./ShortcutsPage"
import ThemePage from "./ThemePage"
import ToolsPage from "./ToolsPage"
import WorkspacesPage from "./WorkspacesPage"

const PAGES = [
    { id: "layout", label: "Layout", icon: "dashboard_customize" },
    { id: "workspaces", label: "Workspaces", icon: "view_carousel" },
    { id: "shortcuts", label: "Shortcuts", icon: "keyboard" },
    { id: "battery", label: "Battery", icon: "battery_full" },
    { id: "theme", label: "Theme", icon: "palette" },
    { id: "tools", label: "Programs", icon: "extension" },
    { id: "device", label: "This PC", icon: "computer" },
] as const
type PageId = (typeof PAGES)[number]["id"]

const [page, setPage] = createState<PageId>("layout")

function BatteryPage() {
    return (
        <Section title="Battery indicator">
            <ChoiceRow
                title="Colors"
                hint="Health is green above 50%, yellow below 50% and red below 20%. It hides at 100%."
                option={settings.battery.colors}
                options={[
                    { id: "health", label: "Health" },
                    { id: "theme", label: "Match theme" },
                ]}
            />
            <SwitchRow title="Line under the battery icon" option={settings.battery.underline} />
            <SwitchRow
                title="Glow across the bar"
                hint="Fills the bar up to the charge level. Needs the full-width bar."
                option={settings.batteryStrip.enabled}
            />
        </Section>
    )
}

export default function Settings() {
    return (
        <Popup
            name="settings"
            layout="center"
            onOpen={(arg) => {
                clearSelection()
                refreshMonitors()
                if (PAGES.some((p) => p.id === arg)) setPage(arg as PageId)
            }}
        >
            <box class="settings" orientation={Gtk.Orientation.VERTICAL} spacing={12} widthRequest={820} heightRequest={620}>
                <box spacing={8}>
                    <Icon name="tune" size={22} class="accent" />
                    <label class="popup-title" label="Customize" hexpand halign={Gtk.Align.START} />
                    <button class="pill-button" onClicked={() => openPopup("wallpaper")}>
                        <box spacing={4}>
                            <Icon name="wallpaper" size={16} />
                            <label label="Wallpaper" />
                        </box>
                    </button>
                    <button class="icon-button" tooltipText="Close" onClicked={() => closePopup("settings")}>
                        <Icon name="close" size={20} />
                    </button>
                </box>
                <box spacing={14} vexpand>
                    <box class="settings-nav" orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                        {PAGES.map((p) => (
                            <button class={page((c) => `settings-tab ${c === p.id ? "active" : ""}`)} onClicked={() => setPage(p.id)}>
                                <box spacing={10}>
                                    <Icon name={p.icon} size={20} fill={page((c) => c === p.id)} />
                                    <label label={p.label} />
                                </box>
                            </button>
                        ))}
                    </box>
                    <stack
                        hexpand
                        vexpand
                        transitionType={Gtk.StackTransitionType.CROSSFADE}
                        transitionDuration={150}
                        visibleChildName={page}
                    >
                        {[
                            { id: "layout", Page: LayoutPage },
                            { id: "workspaces", Page: WorkspacesPage },
                            { id: "battery", Page: BatteryPage },
                            { id: "theme", Page: ThemePage },
                            { id: "shortcuts", Page: ShortcutsPage },
                            { id: "tools", Page: ToolsPage },
                            { id: "device", Page: DevicePage },
                        ].map(({ id, Page }) => (
                            <scrolledwindow $type="named" name={id} hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                                <box class="settings-page" orientation={Gtk.Orientation.VERTICAL}>
                                    <Page />
                                </box>
                            </scrolledwindow>
                        ))}
                    </stack>
                </box>
            </box>
        </Popup>
    )
}
