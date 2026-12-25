import { Gtk, Gdk, Astal } from "ags/gtk4"
import GLib from "gi://GLib"
import { createState, createComputed, onCleanup } from "gnim"
import { gicon } from "../../shared/lib/app-icons"
import { HState, hstate } from "../../shared/lib/hyprland"
import { workspaceTitle } from "../../shared/services/desktop/workspaces"
import { closePopup, popupOpen } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { Popup } from "../../shared/ui/Popup"
import { createPreview, monitorArea, Preview } from "./WorkspacePreview"
import { allApps, refreshProviders, Result, search } from "./providers"

const NAME = "overview"
const PREVIEW_W = 300
const PER_ROW = 5
const MAX_VISIBLE = 8
const ROW_H = 60

const MODES = [
    { id: "grid", prefix: "", icon: "grid_view", label: "Workspaces" },
    { id: "apps", prefix: "", icon: "apps", label: "Apps" },
    { id: "run", prefix: ">", icon: "terminal", label: "Run" },
    { id: "calc", prefix: "=", icon: "calculate", label: "Calculator" },
    { id: "clipboard", prefix: ";", icon: "content_paste", label: "Clipboard" },
] as const
type Mode = (typeof MODES)[number]["id"]

const close = () => closePopup(NAME)

/** Workspace grid + special workspace row, maintained imperatively. */
function createGrid() {
    const root = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 16,
        cssClasses: ["overview-grid"],
    })
    const grid = new Gtk.Grid({ rowSpacing: 12, columnSpacing: 12, halign: Gtk.Align.CENTER })
    const specialRow = new Gtk.Box({ spacing: 12, halign: Gtk.Align.CENTER, cssClasses: ["overview-specials"] })
    root.append(grid)
    root.append(specialRow)

    let normal = new Map<string, Preview>()
    let specials = new Map<string, Preview>()
    let layoutKey = ""
    let height = 0

    function update(s: HState) {
        const focused = s.monitors.find((m) => m.focused) ?? s.monitors[0]
        const area = monitorArea(focused)
        const h = Math.round((PREVIEW_W * area.h) / area.w)
        if (h !== height) {
            // monitor aspect changed: rebuild everything
            height = h
            layoutKey = ""
            normal = new Map()
            specials = new Map()
        }

        const set = new Set<number>()
        for (const w of s.workspaces) if (w.id > 0) set.add(w.id)
        for (const c of s.clients) if (c.workspace.id > 0) set.add(c.workspace.id)
        for (let i = 1; i <= settings.bar.minWorkspaces.peek(); i++) set.add(i)
        const ids = [...set].sort((a, b) => a - b)
        const sws = settings.bar.specialWorkspaces.peek()

        const names = settings.workspaces.peek()
        const label = (id: number) => workspaceTitle(String(id), names[id] ?? {})

        const key = `${ids.map((id) => `${id}:${label(id)}`).join(",")}|${sws.map((w) => `${w.name}:${w.icon}:${w.label}`).join(",")}|${h}`
        if (key !== layoutKey) {
            layoutKey = key
            let child = grid.get_first_child()
            while (child) {
                const next = child.get_next_sibling()
                grid.remove(child)
                child = next
            }
            child = specialRow.get_first_child()
            while (child) {
                const next = child.get_next_sibling()
                specialRow.remove(child)
                child = next
            }

            const nextNormal = new Map<string, Preview>()
            ids.forEach((id, i) => {
                const k = `${id}:${label(id)}`
                const p = normal.get(k) ?? createPreview({ kind: "normal", id, label: label(id) }, PREVIEW_W, h, close)
                nextNormal.set(k, p)
                grid.attach(p.widget, i % PER_ROW, Math.floor(i / PER_ROW), 1, 1)
            })
            normal = nextNormal

            const nextSpecial = new Map<string, Preview>()
            const sw = Math.round(PREVIEW_W * 0.75)
            const sh = Math.round(h * 0.75)
            for (const ws of sws) {
                const k = `${ws.name}:${ws.icon}:${ws.label}`
                const p = specials.get(k) ?? createPreview({ kind: "special", ...ws }, sw, sh, close)
                nextSpecial.set(k, p)
                specialRow.append(p.widget)
            }
            specials = nextSpecial
            specialRow.visible = sws.length > 0
        }

        for (const p of normal.values()) p.update(s)
        for (const p of specials.values()) p.update(s)
    }

    return { widget: root, update }
}

function ResultIcon(r: Result) {
    if (r.icon) {
        return new Gtk.Image({ gicon: gicon(r.icon), pixelSize: 32, cssClasses: ["overview-result-icon"] })
    }
    const box = new Gtk.Box({ cssClasses: ["overview-result-glyph"], valign: Gtk.Align.CENTER, hexpand: false })
    box.append(
        new Gtk.Label({
            label: r.glyph ?? "search",
            cssClasses: ["icon"],
            hexpand: true,
            halign: Gtk.Align.CENTER,
        }),
    )
    return box
}

/** Results list; rows are rebuilt per query, selection is updated in place. */
function createResults(onActivate: (r: Result) => void) {
    const list = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 2, cssClasses: ["overview-results-list"] })
    const scroll = new Gtk.ScrolledWindow({
        hscrollbarPolicy: Gtk.PolicyType.NEVER,
        vscrollbarPolicy: Gtk.PolicyType.AUTOMATIC,
        propagateNaturalHeight: true,
        maxContentHeight: MAX_VISIBLE * ROW_H,
        cssClasses: ["overview-results"],
    })
    scroll.set_child(list)
    const emptyLabel = new Gtk.Label({ label: "No results", cssClasses: ["overview-no-results", "dim"] })
    const root = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL })
    root.append(scroll)
    root.append(emptyLabel)

    let rows: Gtk.Button[] = []
    let items: Result[] = []
    let selected = 0

    // Rows appearing or scrolling under a resting pointer must not steal the selection.
    let pointer: [number, number] | null = null
    let pointerMoved = false
    const track = new Gtk.EventControllerMotion({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
    track.connect("motion", (_c, x: number, y: number) => {
        pointerMoved = pointer !== null && (pointer[0] !== x || pointer[1] !== y)
        pointer = [x, y]
    })
    scroll.add_controller(track)

    function ensureVisible(row: Gtk.Widget) {
        const adj = scroll.vadjustment
        const [ok, rect] = row.compute_bounds(list)
        if (!ok) return
        const top = rect.get_y()
        const bottom = top + rect.get_height()
        if (top < adj.value) adj.value = top
        else if (bottom > adj.value + adj.pageSize) adj.value = bottom - adj.pageSize
    }

    function select(i: number) {
        if (!rows.length) return
        selected = ((i % rows.length) + rows.length) % rows.length
        rows.forEach((r, idx) => {
            if (idx === selected) r.add_css_class("active")
            else r.remove_css_class("active")
        })
        ensureVisible(rows[selected])
    }

    function set(results: Result[], keepSelection = false) {
        const prev = keepSelection ? selected : 0
        for (const r of rows) list.remove(r)
        items = results
        rows = results.map((r, i) => {
            const content = new Gtk.Box({ spacing: 14 })
            content.append(ResultIcon(r))
            const text = new Gtk.Box({
                orientation: Gtk.Orientation.VERTICAL,
                valign: Gtk.Align.CENTER,
                hexpand: true,
            })
            text.append(
                new Gtk.Label({
                    label: r.title,
                    xalign: 0,
                    ellipsize: 3,
                    maxWidthChars: 60,
                    cssClasses: ["list-title", "overview-result-title"],
                }),
            )
            if (r.subtitle) {
                text.append(
                    new Gtk.Label({
                        label: r.subtitle,
                        xalign: 0,
                        ellipsize: 3,
                        maxWidthChars: 70,
                        cssClasses: ["list-subtitle", "overview-result-subtitle"],
                    }),
                )
            }
            content.append(text)
            if (r.action) {
                content.append(
                    new Gtk.Label({
                        label: r.action,
                        valign: Gtk.Align.CENTER,
                        cssClasses: ["overview-result-action"],
                    }),
                )
            }
            const btn = new Gtk.Button({
                child: content,
                focusable: false,
                focusOnClick: false,
                cssClasses: ["overview-result", "list-item"],
            })
            btn.connect("clicked", () => onActivate(r))
            const motion = new Gtk.EventControllerMotion()
            motion.connect("motion", () => {
                if (pointerMoved && selected !== i) select(i)
            })
            btn.add_controller(motion)
            list.append(btn)
            return btn
        })
        scroll.visible = rows.length > 0
        emptyLabel.visible = rows.length === 0
        scroll.vadjustment.value = 0
        selected = 0
        if (rows.length) select(Math.min(prev, rows.length - 1))
    }

    return {
        widget: root,
        set,
        move: (delta: number) => select(selected + delta),
        activate: () => {
            const r = items[selected]
            if (r) onActivate(r)
        },
        get selectedIndex() {
            return selected
        },
    }
}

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

    const grid = createGrid()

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
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 260, () => {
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
                    transitionDuration={160}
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
