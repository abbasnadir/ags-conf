// The Customize window: list of pages on the left, page on the right.
import { Gdk, Gtk } from "ags/gtk4"
import { createState, createComputed } from "gnim"
import { closePopup, focusedGdkMonitor, openPopup } from "../../shared/services/popups"
import { animated } from "../../shared/settings/animations"
import { Icon } from "../../shared/ui/Icon"
import { Lazy, Popup } from "../../shared/ui/Popup"
import DevicePage, { refreshMonitors } from "./pages/DevicePage"
import PanelsPage from "./pages/PanelsPage"
import PowerPage from "./pages/PowerPage"
import ProgramsPage from "./pages/ProgramsPage"
import WorkspacesPage, { closeWorkspace } from "./pages/WorkspacesPage"
import BarPage from "./pages/bar/BarPage"
import { closeItem } from "./pages/bar/items"
import CssPage from "./pages/css/CssPage"
import { closeStyle } from "./pages/css/state"
import { closeHyprland } from "./pages/shortcuts/HyprlandKeys"
import ShortcutsPage from "./pages/shortcuts/ShortcutsPage"
import ThemePage from "./pages/theme/ThemePage"

const PAGES = [
    { id: "theme", label: "Theme", icon: "palette", Page: ThemePage },
    { id: "bar", label: "Bar", icon: "toolbar", Page: BarPage },
    { id: "panels", label: "Panels", icon: "dock_to_right", Page: PanelsPage },
    { id: "workspaces", label: "Workspaces", icon: "view_carousel", Page: WorkspacesPage },
    { id: "shortcuts", label: "Shortcuts", icon: "keyboard", Page: ShortcutsPage },
    { id: "power", label: "Power", icon: "bedtime", Page: PowerPage },
    { id: "programs", label: "Programs", icon: "extension", Page: ProgramsPage },
    { id: "css", label: "Custom CSS", icon: "code", Page: CssPage },
    { id: "pc", label: "This PC", icon: "computer", Page: DevicePage },
] as const
type PageId = (typeof PAGES)[number]["id"]

/** Older names that scripts may still use */
const ALIASES: Record<string, PageId> = { sidebar: "panels", music: "panels", ai: "panels", layout: "bar", battery: "bar", tools: "programs", device: "pc" }

const [page, setPage] = createState<PageId>("theme")
/** Turns true after the first page is known, so only that one is built. */
const [opened, setOpened] = createState(false)
const [size, setSize] = createState({ width: 940, height: 720 })

/** Closes the detail screens; false when none was open. */
const goBack = () => [closeItem(), closeWorkspace(), closeStyle(), closeHyprland()].some(Boolean)

export default function Settings() {
    return (
        <Popup
            name="settings"
            layout="center"
            onOpen={(arg) => {
                goBack()
                refreshMonitors()
                const { width, height } = focusedGdkMonitor().get_geometry()
                setSize({ width: Math.min(940, width - 80), height: Math.min(720, height - 180) })
                const id = ALIASES[arg ?? ""] ?? arg
                if (PAGES.some((p) => p.id === id)) setPage(id as PageId)
                setOpened(true)
            }}
            onKey={(key) => key === Gdk.KEY_Escape && goBack()}
        >
            <box class="settings" spacing={18} widthRequest={size((s) => s.width)} heightRequest={size((s) => s.height)}>
                <box class="settings-nav" orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                    <label class="popup-title" label="Customize" halign={Gtk.Align.START} />
                    {PAGES.map((p) => (
                        <button
                            class={page((c) => `settings-tab ${c === p.id ? "active" : ""}`)}
                            onClicked={() => {
                                goBack()
                                setPage(p.id)
                            }}
                        >
                            <box spacing={12}>
                                <Icon name={p.icon} size={20} fill={page((c) => c === p.id)} />
                                <label label={p.label} />
                            </box>
                        </button>
                    ))}
                    <box vexpand />
                    <button class="settings-tab" onClicked={() => openPopup("wallpaper")}>
                        <box spacing={12}>
                            <Icon name="wallpaper" size={20} />
                            <label label="Wallpapers" />
                        </box>
                    </button>
                    <button class="settings-tab" onClicked={() => closePopup("settings")}>
                        <box spacing={12}>
                            <Icon name="close" size={20} />
                            <label label="Close" />
                        </box>
                    </button>
                </box>
                <stack
                    hexpand
                    vexpand
                    transitionType={Gtk.StackTransitionType.CROSSFADE}
                    transitionDuration={animated(150)}
                    visibleChildName={page}
                >
                    {PAGES.map(({ id, Page }) => (
                        <box $type="named" name={id}>
                            <Lazy when={createComputed(() => opened() && page() === id)}>{() => <Page />}</Lazy>
                        </box>
                    ))}
                </stack>
            </box>
        </Popup>
    )
}
