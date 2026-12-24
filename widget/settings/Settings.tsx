import { Gtk } from "ags/gtk4"
import { createState } from "gnim"
import { settings } from "../../lib/settings"
import { Icon } from "../../lib/icons"
import { Popup, closePopup, openPopup } from "../../lib/popup"
import { ChoiceRow, Section, SliderRow, SwitchRow } from "./common"
import LayoutPage, { clearSelection } from "./LayoutPage"
import ThemePage from "./ThemePage"

const PAGES = [
    { id: "layout", label: "Layout", icon: "dashboard_customize" },
    { id: "workspaces", label: "Workspaces", icon: "view_carousel" },
    { id: "battery", label: "Battery", icon: "battery_full" },
    { id: "theme", label: "Theme", icon: "palette" },
] as const
type PageId = (typeof PAGES)[number]["id"]

const [page, setPage] = createState<PageId>("layout")

function WorkspacesPage() {
    const { bar } = settings
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
            <Section title="Look">
                <ChoiceRow
                    title="Show each workspace as"
                    option={bar.workspaceStyle}
                    options={[
                        { id: "preview", label: "Preview" },
                        { id: "numbers", label: "Number" },
                        { id: "dots", label: "Dot" },
                    ]}
                />
            </Section>
            <Section title="When there are many">
                <SliderRow title="Fit in the bar" option={bar.maxWorkspaces} min={2} max={12} step={1} />
                <ChoiceRow
                    title="Put the rest"
                    option={bar.overflow}
                    options={[
                        { id: "menu", label: "In a menu" },
                        { id: "rows", label: "In a second row" },
                        { id: "all", label: "In the bar anyway" },
                    ]}
                />
                <SliderRow
                    title="Always show at least"
                    hint="Empty workspaces fill up to this number"
                    option={bar.minWorkspaces}
                    min={1}
                    max={10}
                    step={1}
                />
            </Section>
        </box>
    )
}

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
