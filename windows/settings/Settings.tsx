// The Customize window. It starts with the home page, which has a tile for every page, and later opens where it was left.
// Pages have a list of all pages on their left. The search is above both.
import { Gdk, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createComputed, createState, For, With } from "gnim"
import { closePopup, focusedGdkMonitor } from "../../shared/services/popups"
import { animated } from "../../shared/settings/animations"
import { Icon } from "../../shared/ui/Icon"
import { Lazy, Popup } from "../../shared/ui/Popup"
import { Told } from "./feedback"
import { detailOf, goBack, goTo, page, PageId } from "./nav"
import { closeOffer, Offered } from "./Offer"
import HomePage from "./pages/HomePage"
import LockPage from "./pages/LockPage"
import ShortcutsPage from "./pages/ShortcutsPage"
import WorkspacesPage from "./pages/WorkspacesPage"
import BarPage, { BarScreen, barScreens } from "./pages/bar/BarPage"
import EditorPage, { EditorScreen, editorScreens } from "./pages/editor/EditorPage"
import { refuseWeb } from "./pages/editor/web"
import { WebQuestion } from "./pages/editor/WebQuestion"
import { refreshMonitors } from "./pages/power/Modes"
import PowerPage from "./pages/power/PowerPage"
import SidebarPage from "./pages/sidebar/SidebarPage"
import { SidebarScreen, sidebarScreens } from "./pages/sidebar/parts"
import SystemPage from "./pages/system/SystemPage"
import { refuseTheme } from "./pages/theme/own-themes"
import ThemePage, { ThemeScreen, themeScreens } from "./pages/theme/ThemePage"
import { ThemeQuestion } from "./pages/theme/ThemeQuestion"
import WindowsPage from "./pages/windows/WindowsPage"
import { WindowScreen, windowScreens } from "./pages/windows/screens"
import { Page } from "./rows/layout"
import { entriesOf, Entry, openEntry, pageEntry, screenEntries, search } from "./search"

type PageInfo = {
    id: PageId
    label: string
    icon: string
    Page: () => JSX.Element
    /** Names of its detail screens, opened with goTo("page/name"). Pages without it take care of theirs themselves. */
    screens?: string[]
    Screen?: (props: { id: any }) => JSX.Element
}

const PAGES: PageInfo[] = [
    { id: "theme", label: "Personalization", icon: "palette", Page: ThemePage, screens: themeScreens, Screen: ThemeScreen },
    { id: "lock", label: "Lock screen", icon: "lock", Page: LockPage },
    { id: "bar", label: "Bar", icon: "toolbar", Page: BarPage, screens: barScreens, Screen: BarScreen },
    { id: "sidebar", label: "Sidebar", icon: "dock_to_right", Page: SidebarPage, screens: sidebarScreens, Screen: SidebarScreen },
    { id: "windows", label: "Windows", icon: "select_window", Page: WindowsPage, screens: windowScreens, Screen: WindowScreen },
    { id: "workspaces", label: "Workspaces", icon: "view_carousel", Page: WorkspacesPage },
    { id: "shortcuts", label: "Shortcuts", icon: "keyboard", Page: ShortcutsPage },
    { id: "power", label: "Power", icon: "bedtime", Page: PowerPage },
    { id: "system", label: "System", icon: "computer", Page: SystemPage },
]
/** For experts, so it stays apart from the others */
const EDITOR_PAGE: PageInfo = { id: "editor", label: "Theme editor", icon: "format_paint", Page: EditorPage, screens: editorScreens, Screen: EditorScreen }
/** What the search reads */
const ALL_PAGES = [...PAGES, EDITOR_PAGE]

/** Turns true after the first page is known, so only that one is built. */
const [opened, setOpened] = createState(false)
const [size, setSize] = createState({ width: 1000, height: 720 })

// ---------------------------------------------------------------- search

const [query, setQuery] = createState("")
/** What the search finds on each page and screen */
const [entries, setEntries] = createState<Record<string, Entry[]>>({})
const roots = {} as Record<PageId, Gtk.Widget>
/** The same without the screen that is open on it */
const mains: Partial<Record<PageId, Gtk.Widget>> = {}
/** Pages that were built for the search */
const [built, setBuilt] = createState<PageId[]>([])

const results = createComputed(() => {
    const text = query()
    return text ? search(Object.values(entries()).flat(), text) : []
})

/**
 * Reads all pages and then their screens, one at a time so that typing stays smooth. Pages that were never open are
 * built first. Screens are only built to be read, and only once.
 */
function readPages() {
    const jobs = ALL_PAGES.map(({ id, label }) => () => {
        if (!built.peek().includes(id)) setBuilt([...built.peek(), id])
        const found = entriesOf({ path: id, place: label }, mains[id]?.get_first_child() ?? roots[id])
        setEntries({ ...entries.peek(), [id]: [pageEntry(id, label), ...found] })
    })
    for (const { id, label, screens = [], Screen } of ALL_PAGES) {
        for (const screen of screens) {
            const path = `${id}/${screen}`
            if (entries.peek()[path]) continue
            jobs.push(() => setEntries({ ...entries.peek(), [path]: screenEntries(path, label, () => Screen!({ id: screen })) }))
        }
    }
    GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
        const next = query.peek() ? jobs.shift() : undefined
        next?.()
        return next ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE
    })
}

let searchField: Gtk.Entry

function SearchField() {
    return (
        <entry
            class="settings-search"
            widthRequest={300}
            valign={Gtk.Align.CENTER}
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
    openEntry(entry, () => roots[page.peek()])
}

function Results() {
    return (
        <Page title="Search" onBack={endSearch}>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={2}>
                <For each={results}>
                    {(entry: Entry) => (
                        <button class="list-item" onClicked={() => open(entry)}>
                            <box spacing={12}>
                                <label class="settings-title" label={entry.title} hexpand xalign={0} ellipsize={3} />
                                <label class="hint" label={[entry.place, entry.section].filter(Boolean).join(" › ")} />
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

function Tab({ id, label, icon }: Pick<PageInfo, "id" | "label" | "icon">) {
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

/** A page, or the screen of it that is open. */
function PageWithScreens({ id, Page, screens, Screen }: PageInfo) {
    if (!screens || !Screen) return <Page />
    const detail = detailOf(id)
    const open = createComputed(() => (screens.includes(detail() ?? "") ? detail() : null))
    return (
        <box>
            <box visible={open((s) => s === null)} hexpand $={(self) => (mains[id] = self)}>
                <Page />
            </box>
            <box visible={open((s) => s !== null)} hexpand>
                <With value={open}>{(s) => s && <Screen id={s} />}</With>
            </box>
        </box>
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
                refreshMonitors()
                const { width, height } = focusedGdkMonitor().get_geometry()
                setSize({ width: Math.min(1000, width - 80), height: Math.min(720, height - 180) })
                setOpened(true)
                searchField.grab_focus()
            }}
            onKey={(key) => key === Gdk.KEY_Escape && (refuseWeb() || refuseTheme() || closeOffer() || endSearch() || goBack())}
        >
            <overlay>
                <box
                    class="settings"
                    orientation={Gtk.Orientation.VERTICAL}
                    spacing={12}
                    widthRequest={size((s) => s.width)}
                    heightRequest={size((s) => s.height)}
                >
                    <box class="settings-top" spacing={12}>
                        <label class="popup-title" label="Customize" halign={Gtk.Align.START} hexpand />
                        <SearchField />
                        <button class="icon-button" tooltipText="Close" valign={Gtk.Align.CENTER} onClicked={() => closePopup("settings")}>
                            <Icon name="close" size={20} />
                        </button>
                    </box>
                    <box spacing={18}>
                        <box class="settings-nav" orientation={Gtk.Orientation.VERTICAL} spacing={4} visible={page((p) => p !== "home")}>
                            <Tab id="home" label="Home" icon="home" />
                            {PAGES.map((p) => (
                                <Tab {...p} />
                            ))}
                            <box vexpand />
                            <Tab {...EDITOR_PAGE} />
                        </box>
                        <stack
                            hexpand
                            vexpand
                            // The home page has no list next to it, so it may be wider.
                            hhomogeneous={false}
                            transitionType={Gtk.StackTransitionType.CROSSFADE}
                            transitionDuration={animated(150)}
                            visibleChildName={createComputed(() => (query() ? "search" : page()))}
                        >
                            <box $type="named" name="home">
                                <Lazy when={opened}>{() => <HomePage height={size((s) => s.height)} />}</Lazy>
                            </box>
                            {ALL_PAGES.map((info) => (
                                <box $type="named" name={info.id} $={(self) => (roots[info.id] = self)}>
                                    <Lazy when={createComputed(() => opened() && (page() === info.id || built().includes(info.id)))}>
                                        {() => <PageWithScreens {...info} />}
                                    </Lazy>
                                </box>
                            ))}
                            <box $type="named" name="search">
                                <Results />
                            </box>
                        </stack>
                    </box>
                </box>
                <Offered $type="overlay" />
                <WebQuestion $type="overlay" />
                <ThemeQuestion $type="overlay" />
                <Told $type="overlay" />
            </overlay>
        </Popup>
    )
}
