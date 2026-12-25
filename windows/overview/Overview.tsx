// Overview and app launcher: search field, workspace grid and results.
import { Gtk, Gdk, Astal } from "ags/gtk4"
import GLib from "gi://GLib"
import { createState, createComputed, onCleanup } from "gnim"
import { hstate } from "../../shared/lib/hyprland"
import { closePopup, popupOpen } from "../../shared/services/popups"
import { animated } from "../../shared/settings/animations"
import { Icon } from "../../shared/ui/Icon"
import { Popup } from "../../shared/ui/Popup"
import { createGrid } from "./grid"
import { Result } from "./result"
import { createResults } from "./results"
import { allApps, refreshProviders, search } from "./search"

const NAME = "overview"

const MODES = [
    { id: "grid", prefix: "", icon: "grid_view", label: "Workspaces" },
    { id: "apps", prefix: "", icon: "apps", label: "Apps" },
    { id: "run", prefix: ">", icon: "terminal", label: "Run" },
    { id: "calc", prefix: "=", icon: "calculate", label: "Calculator" },
    { id: "clipboard", prefix: ";", icon: "content_paste", label: "Clipboard" },
] as const
type Mode = (typeof MODES)[number]["id"]

const close = () => closePopup(NAME)

export default function Overview() {
    const [query, setQuery] = createState("")
    // what an empty query shows: the workspace grid or the full app list
    const [home, setHome] = createState<"grid" | "apps">("grid")
    const mode = createComputed((): Mode => {
        const text = query()
        const prefixed = MODES.find((m) => m.prefix && text.startsWith(m.prefix))
        if (prefixed) return prefixed.id
        return text ? "apps" : home()
    })
    const open = popupOpen(NAME)
    let entry: Gtk.Entry | null = null
    let generation = 0
    let pendingId: number | null = null

    const grid = createGrid(close)

    const activate = (r: Result) => {
        try {
            r.activate()
        } catch (e) {
            console.error("overview: activate failed", e)
        }
        // onClose clears the query once the closing animation is done
        close()
    }
    const results = createResults(activate)

    function runSearch(text: string) {
        const gen = ++generation
        if (pendingId !== null) {
            GLib.source_remove(pendingId)
            pendingId = null
        }
        if (!text) return results.set(home.peek() === "apps" ? allApps() : [])

        const s = search(text)
        results.set(s.sync)
        if (!s.pending) return
        const pending = s.pending
        pendingId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
            pendingId = null
            pending().then((extra) => {
                if (gen !== generation || !extra.length) return
                const untouched = results.selectedIndex === 0
                results.set(s.pendingFirst ? [...extra, ...s.sync] : [...s.sync, ...extra], !untouched)
            })
            return GLib.SOURCE_REMOVE
        })
    }

    const onOpen = (arg?: string) => {
        refreshProviders()
        grid.update(hstate.peek())
        const initial = arg && arg !== "search" && arg !== "overview" ? arg : ""
        setHome(arg === "search" ? "apps" : "grid")
        entry?.set_text(initial)
        runSearch(initial)
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            entry?.grab_focus()
            if (initial) entry?.set_position(-1)
            return GLib.SOURCE_REMOVE
        })
    }

    const onClose = () => {
        // clear after the closing animation so the content doesn't jump while hiding
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, animated(220).peek() + 40, () => {
            if (!open.peek()) entry?.set_text("")
            return GLib.SOURCE_REMOVE
        })
    }

    const setMode = (id: Mode) => {
        const { prefix } = MODES.find((m) => m.id === id)!
        const text = query.peek().replace(/^[>=;]\s*/, "")
        setHome(id === "grid" ? "grid" : "apps")
        entry?.set_text(id === "grid" ? "" : prefix + text)
        runSearch(query.peek())
        entry?.grab_focus()
        entry?.set_position(-1)
    }

    const onKey = (keyval: number, state: Gdk.ModifierType) => {
        if (mode.peek() === "grid") return false
        const shift = (state & Gdk.ModifierType.SHIFT_MASK) !== 0
        switch (keyval) {
            case Gdk.KEY_Down:
                results.move(1)
                return true
            case Gdk.KEY_Up:
                results.move(-1)
                return true
            case Gdk.KEY_Tab:
                results.move(shift ? -1 : 1)
                return true
            case Gdk.KEY_ISO_Left_Tab:
                results.move(-1)
                return true
            case Gdk.KEY_Return:
            case Gdk.KEY_KP_Enter:
                results.activate()
                return true
        }
        return false
    }

    return (
        <Popup
            name={NAME}
            layout="top-center"
            dim
            keymode={Astal.Keymode.EXCLUSIVE}
            onOpen={onOpen}
            onClose={onClose}
            onKey={onKey}
        >
            <box
                class="overview"
                orientation={Gtk.Orientation.VERTICAL}
                spacing={18}
                $={() => {
                    onCleanup(
                        hstate.subscribe(() => {
                            if (open.peek()) grid.update(hstate.peek())
                        }),
                    )
                    onCleanup(query.subscribe(() => runSearch(query.peek())))
                }}
            >
                <box class="overview-search" spacing={10} halign={Gtk.Align.CENTER}>
                    <Icon name="search" size={22} class="overview-search-icon" />
                    <entry
                        class="overview-entry"
                        hexpand
                        placeholderText="Search apps, windows, = math, > command, ; clipboard"
                        onNotifyText={(self) => setQuery(self.text)}
                        $={(self) => {
                            entry = self
                            // capture phase: handle navigation before GtkText eats Up/Down/Tab
                            const keys = new Gtk.EventControllerKey({
                                propagationPhase: Gtk.PropagationPhase.CAPTURE,
                            })
                            keys.connect("key-pressed", (_c, keyval, _code, state) => onKey(keyval, state))
                            self.add_controller(keys)
                        }}
                    />
                </box>
                <box class="overview-modes" spacing={8} halign={Gtk.Align.CENTER}>
                    {MODES.map((m) => (
                        <button
                            class={mode((cur) => `chip ${cur === m.id ? "active" : ""}`)}
                            focusable={false}
                            focusOnClick={false}
                            onClicked={() => setMode(m.id)}
                        >
                            <box spacing={6}>
                                <Icon name={m.icon} size={16} />
                                <label label={m.label} />
                            </box>
                        </button>
                    ))}
                </box>
                <stack
                    class="overview-stack"
                    transitionType={Gtk.StackTransitionType.CROSSFADE}
                    transitionDuration={animated(160)}
                    hhomogeneous={false}
                    vhomogeneous={false}
                    interpolateSize
                    visibleChildName={mode((m) => (m === "grid" ? "grid" : "results"))}
                >
                    <box $type="named" name="grid" halign={Gtk.Align.CENTER} $={(self) => self.append(grid.widget)} />
                    <box
                        $type="named"
                        name="results"
                        class="overview-results-page"
                        halign={Gtk.Align.CENTER}
                        valign={Gtk.Align.START}
                        $={(self) => self.append(results.widget)}
                    />
                </stack>
            </box>
        </Popup>
    )
}
