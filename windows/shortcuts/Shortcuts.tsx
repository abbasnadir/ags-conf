// List of all shortcuts at once, to look one up. They are changed in Customize > Shortcuts.
import { Gdk, Gtk } from "ags/gtk4"
import { createComputed, createState, For } from "gnim"
import { keyCaps, prettyKeys } from "../../shared/lib/keys"
import { GROUPS, keysOf, shortcuts, works } from "../../shared/services/desktop/shortcuts/shortcuts"
import { closePopup, focusedGdkMonitor, openPopup } from "../../shared/services/popups"
import { Icon } from "../../shared/ui/Icon"
import { Popup } from "../../shared/ui/Popup"

const NAME = "shortcuts"
const COLUMNS = 3

type Line = { label: string; keys: string[] }
type Card = { title: string; lines: Line[] }

const ARROWS = ["←", "→", "↑", "↓"]

/** Names for both directions */
const PAIRS: Record<string, string> = {
    "Focus": "Focus a window",
    "Go to the next workspace": "Next workspace",
    "Move the window to the next workspace": "Move the window there",
}

/** The same with other arrows or keys becomes one line, such as "Focus left" and "Focus right". */
function merge(lines: Line[]): Line[] {
    const rows = new Map<string, Line>()
    for (const { label, keys } of lines) {
        const last = keys.at(-1)!
        const isDirection = ARROWS.includes(last) || last.startsWith("Scroll ")
        const name = isDirection ? label.replace(/ (left|right|up|down)$/, "").replace("previous", "next") : label
        const at = JSON.stringify([name, keys.slice(0, -1), isDirection && last.split(" ")[0].replace(/^[^S].*/, "arrows")])
        const row = rows.get(at)
        if (!row) rows.set(at, { label, keys: [...keys] })
        else {
            const all = [...row.keys.at(-1)!.split(" "), last]
            row.label = PAIRS[name] ?? name
            row.keys[row.keys.length - 1] = !isDirection
                ? `${row.keys.at(-1)} / ${last}`
                : last.startsWith("Scroll ")
                  ? "Scroll"
                  : ARROWS.filter((a) => all.includes(a)).join(" ")
        }
    }
    return [...rows.values()]
}

/** Ten workspaces on the keys 1 to 0 become one line. */
function shorten(lines: (Line & { id: string })[]): Line[] {
    const rest: Line[] = []
    const rows = new Map<string, Line>()
    for (const { id, label, keys } of lines) {
        const [, kind, number] = id.match(/^(go|move):(\d+)$/) ?? []
        if (!kind || keys.at(-1) !== String(Number(number) % 10)) {
            rest.push({ label, keys })
            continue
        }
        const start = [kind, ...keys.slice(0, -1)].join("+")
        const row = rows.get(start)
        if (row) row.keys[row.keys.length - 1] = `${row.keys.at(-1)!.split(" ")[0]} – ${keys.at(-1)}`
        else rows.set(start, { label: kind === "go" ? "Go to a workspace" : "Move the window to one", keys: [...keys] })
    }
    return [...rows.values(), ...merge(rest)]
}

function cards(query: string): Card[] {
    const words = query.toLowerCase().trim()
    const lines = shortcuts()
        .filter(works)
        .map((s) => ({ id: s.id, group: s.group, label: s.label, text: keysOf(s) }))
        // The volume and brightness keys say themselves what they do.
        .filter((s) => words !== "" || !/^XF86(Audio|MonBrightness)\w+$/i.test(s.text))
        .filter((s) => s.text && `${s.label} ${s.group} ${prettyKeys(s.text)}`.toLowerCase().includes(words))
        .map((s) => ({ ...s, keys: keyCaps(s.text) }))
    return GROUPS.map((title) => ({ title, lines: shorten(lines.filter((l) => l.group === title)) })).filter((c) => c.lines.length)
}

/** Puts each card into the shortest column so far. */
function columns(list: Card[]): Card[][] {
    const result: Card[][] = Array.from({ length: COLUMNS }, () => [])
    const heights = result.map(() => 0)
    for (const card of list) {
        const shortest = heights.indexOf(Math.min(...heights))
        result[shortest].push(card)
        heights[shortest] += card.lines.length + 2
    }
    return result
}

function CardView({ title, lines }: Card) {
    return (
        <box class="keys-card" orientation={Gtk.Orientation.VERTICAL} spacing={6}>
            <label class="keys-title" label={title} halign={Gtk.Align.START} />
            {lines.map((line) => (
                <box spacing={12}>
                    <label label={line.label} tooltipText={line.label.length > 24 ? line.label : ""} hexpand xalign={0} ellipsize={3} widthChars={18} maxWidthChars={18} />
                    <box spacing={4} valign={Gtk.Align.CENTER}>
                        {line.keys.map((key) => (
                            <label class="keycap" label={key} />
                        ))}
                    </box>
                </box>
            ))}
        </box>
    )
}

export default function Shortcuts() {
    const [query, setQuery] = createState("")
    const [height, setHeight] = createState(700)
    let entry: Gtk.Entry
    const all = createComputed(() => columns(cards(query())))
    return (
        <Popup
            name={NAME}
            layout="center"
            dim
            onOpen={() => {
                setHeight(focusedGdkMonitor().get_geometry().height - 260)
                entry?.set_text("")
                entry?.grab_focus()
            }}
            onKey={(key) => key === Gdk.KEY_Escape && query.peek() !== "" && (entry.set_text(""), true)}
        >
            {() => (
                <box class="keys" orientation={Gtk.Orientation.VERTICAL} spacing={14}>
                    <box spacing={12}>
                        <Icon name="keyboard" size={22} class="accent" />
                        <label class="popup-title" label="Shortcuts" />
                        <entry
                            hexpand
                            halign={Gtk.Align.CENTER}
                            widthChars={34}
                            placeholderText="Search by name or keys"
                            $={(self) => {
                                entry = self
                                self.connect("map", () => self.grab_focus())
                            }}
                            onNotifyText={(self) => setQuery(self.text)}
                        />
                        <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => openPopup("settings", "shortcuts")}>
                            <box spacing={6}>
                                <Icon name="edit" size={16} />
                                <label label="Change them" />
                            </box>
                        </button>
                        <button class="icon-button" tooltipText="Close (Esc)" onClicked={() => closePopup(NAME)}>
                            <Icon name="close" size={20} />
                        </button>
                    </box>
                    <scrolledwindow hscrollbarPolicy={Gtk.PolicyType.NEVER} propagateNaturalHeight maxContentHeight={height}>
                        <box spacing={14} homogeneous>
                            {Array.from({ length: COLUMNS }, (_, i) => (
                                <box orientation={Gtk.Orientation.VERTICAL} spacing={14} widthRequest={360}>
                                    <For each={all((c) => c[i])}>{(card: Card) => <CardView {...card} />}</For>
                                </box>
                            ))}
                        </box>
                    </scrolledwindow>
                    <label class="dim" label="Nothing found" visible={all((c) => c.every((col) => !col.length))} />
                </box>
            )}
        </Popup>
    )
}
