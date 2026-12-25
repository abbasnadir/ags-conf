// The Customize window: search and list of pages on the left, page on the right.
import { Gdk, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createComputed, createState, For } from "gnim"
import { closePopup, focusedGdkMonitor } from "../../shared/services/popups"
import { animated } from "../../shared/settings/animations"
import { Icon } from "../../shared/ui/Icon"
import { Lazy, Popup } from "../../shared/ui/Popup"
import { goBack, goTo, page, PageId } from "./nav"
import ShortcutsPage from "./pages/ShortcutsPage"
import WorkspacesPage from "./pages/WorkspacesPage"
import BackgroundsPage from "./pages/backgrounds/BackgroundsPage"
import BarPage from "./pages/bar/BarPage"
import CssPage from "./pages/css/CssPage"
import PanelsPage from "./pages/panels/PanelsPage"
import { refreshMonitors } from "./pages/power/Modes"
import PowerPage from "./pages/power/PowerPage"
import SystemPage from "./pages/system/SystemPage"
import ThemePage from "./pages/theme/ThemePage"
import { Page } from "./rows/layout"
import { entriesOf, Entry, openEntry, search } from "./search"

type PageInfo = { id: PageId; label: string; icon: string; Page: () => JSX.Element }

const PAGES: PageInfo[] = [
    { id: "theme", label: "Look", icon: "palette", Page: ThemePage },
    { id: "backgrounds", label: "Backgrounds", icon: "wallpaper", Page: BackgroundsPage },
    { id: "bar", label: "Bar", icon: "toolbar", Page: BarPage },
    { id: "panels", label: "Panels", icon: "dock_to_right", Page: PanelsPage },
    { id: "workspaces", label: "Workspaces", icon: "view_carousel", Page: WorkspacesPage },
    { id: "shortcuts", label: "Shortcuts", icon: "keyboard", Page: ShortcutsPage },
    { id: "power", label: "Power", icon: "bedtime", Page: PowerPage },
    { id: "system", label: "System", icon: "computer", Page: SystemPage },
]
/** For experts, so it stays apart from the others */
const CSS_PAGE: PageInfo = { id: "css", label: "Custom CSS", icon: "code", Page: CssPage }
const ALL_PAGES = [...PAGES, CSS_PAGE]

/** Turns true after the first page is known, so only that one is built. */
const [opened, setOpened] = createState(false)
const [size, setSize] = createState({ width: 940, height: 720 })

// ---------------------------------------------------------------- search

const [query, setQuery] = createState("")
const [entries, setEntries] = createState<Partial<Record<PageId, Entry[]>>>({})
const roots = {} as Record<PageId, Gtk.Widget>
/** Pages that were built for the search */
const [built, setBuilt] = createState<PageId[]>([])

const results = createComputed(() => {
    const text = query()
    return text ? search(Object.values(entries()).flat(), text) : []
})

/** Reads all pages, one at a time so that typing stays smooth. Those that were never open are built first. */
function readPages() {
    const waiting = [...ALL_PAGES]
    GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
        const next = waiting.shift()
        if (!next || !query.peek()) return GLib.SOURCE_REMOVE
        const { id } = next
        if (!built.peek().includes(id)) setBuilt([...built.peek(), id])
        setEntries({ ...entries.peek(), [id]: entriesOf(id, roots[id]) })
        return GLib.SOURCE_CONTINUE
    })
}

let searchField: Gtk.Entry

function SearchField() {
    return (
        <entry
            class="settings-search"
            placeholderText="Search"
            primaryIconName="system-search-symbolic"
            $={(self) => (searchField = self)}
            onNotifyText={(self) => {
                const before = query.peek()
                setQuery(self.text.trim())
                if (!before && query.peek()) readPages()
            }}
            onActivate={() => open(results.peek()[0])}
        />
    )
}

/** Empties the field; false when it was empty. */
function endSearch() {
    if (!searchField.text) return false
    searchField.text = ""
    return true
}

function open(entry: Entry | undefined) {
    if (!entry) return
    endSearch()
    openEntry(entry)
}

const pageLabel = ({ path }: Entry) => ALL_PAGES.find((p) => p.id === path.split("/")[0])?.label ?? ""

function Results() {
    return (
        <Page title="Search">
            <box orientation={Gtk.Orientation.VERTICAL} spacing={2}>
                <For each={results}>
                    {(entry: Entry) => (
                        <button class="list-item" onClicked={() => open(entry)}>
                            <box spacing={12}>
                                <label class="settings-title" label={entry.title} hexpand xalign={0} ellipsize={3} />
                                <label class="hint" label={[pageLabel(entry), entry.section].filter(Boolean).join(" › ")} />
                            </box>
                        </button>
                    )}
                </For>
                <label class="dim empty-label" label="Nothing found" visible={results((r) => r.length === 0)} />
            </box>
        </Page>
    )
}

// ---------------------------------------------------------------- window

function Tab({ id, label, icon }: PageInfo) {
    const active = createComputed(() => !query() && page() === id)
    return (
        <button
            class={active((a) => `settings-tab ${a ? "active" : ""}`)}
            onClicked={() => {
                endSearch()
                goTo(id)
            }}
        >
            <box spacing={12}>
                <Icon name={icon} size={20} fill={active} />
                <label label={label} />
            </box>
        </button>
    )
}

export default function Settings() {
    return (
        <Popup
            name="settings"
            layout="center"
            onOpen={(arg) => {
                endSearch()
                if (arg) goTo(arg)
                else goBack()
                refreshMonitors()
                const { width, height } = focusedGdkMonitor().get_geometry()
                setSize({ width: Math.min(940, width - 80), height: Math.min(720, height - 180) })
                setOpened(true)
                searchField.grab_focus()
            }}
            onKey={(key) => key === Gdk.KEY_Escape && (endSearch() || goBack())}
        >
            <box class="settings" spacing={18} widthRequest={size((s) => s.width)} heightRequest={size((s) => s.height)}>
                <box class="settings-nav" orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                    <label class="popup-title" label="Customize" halign={Gtk.Align.START} />
                    <SearchField />
                    {PAGES.map((p) => (
                        <Tab {...p} />
                    ))}
                    <box vexpand />
                    <Tab {...CSS_PAGE} />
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
                    visibleChildName={createComputed(() => (query() ? "search" : page()))}
                >
                    {ALL_PAGES.map(({ id, Page }) => (
                        <box $type="named" name={id} $={(self) => (roots[id] = self)}>
                            <Lazy when={createComputed(() => opened() && (page() === id || built().includes(id)))}>{() => <Page />}</Lazy>
                        </box>
                    ))}
                    <box $type="named" name="search">
                        <Results />
                    </box>
                </stack>
            </box>
        </Popup>
    )
}
