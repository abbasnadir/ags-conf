// The first screen of the Customize window: a square for every page, with a sketch of where on the screen it is.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed } from "gnim"
import { settings } from "../../../shared/settings/options"
import { Icon } from "../../../shared/ui/Icon"
import { goOn, PageId } from "../nav"
import { Shape, Sketch } from "./Sketch"

const COLUMNS = 3
const GAP = 12
/** Search and margins, which the squares have to leave room for */
const AROUND = 84
/** The tile for the theme editor */
const WIDE_HEIGHT = 60

type TileInfo = { title: string; hint: string; page: PageId; picture: () => JSX.Element }

const sketch = (shapes: Shape[] | Accessor<Shape[]>, faint?: Shape[]) => () => <Sketch shapes={shapes} faint={faint} />
const icon = (name: string) => () => <Icon name={name} size={60} class="accent" />

const colors = ["primary", "secondary", "tertiary", "on_surface"].map((color, i) => ({ x: 0.1 + i * 0.205, y: 0.35, w: 0.185, h: 0.3, r: 1, color }))
const sidebar = settings.sidebar.side.get((side) => [{ x: side === "left" ? 0.04 : 0.62, y: 0.08, w: 0.34, h: 0.84 }])

const TILES: TileInfo[] = [
    { title: "Personalization", hint: "Themes, wallpaper, colors", page: "theme", picture: sketch(colors) },
    {
        title: "Bar",
        hint: "Clock, battery, status icons",
        page: "bar",
        picture: sketch([
            { x: 0.04, y: 0.06, w: 0.92, h: 0.13 },
            { x: 0.04, y: 0.81, w: 0.92, h: 0.13 },
        ]),
    },
    { title: "Sidebar", hint: "Quick buttons, calendar", page: "sidebar", picture: sketch(sidebar) },
    {
        title: "Windows",
        hint: "Notifications, music, AI chat",
        page: "windows",
        picture: sketch([{ x: 0.36, y: 0.34, w: 0.5, h: 0.52 }], [{ x: 0.14, y: 0.14, w: 0.5, h: 0.52 }]),
    },
    {
        title: "Lock screen",
        hint: "Clock, password, login",
        page: "lock",
        picture: sketch([
            { x: 0.32, y: 0.24, w: 0.36, h: 0.22 },
            { x: 0.27, y: 0.62, w: 0.46, h: 0.13, r: 1 },
        ]),
    },
    {
        title: "Workspaces",
        hint: "Names, icons, magic ones",
        page: "workspaces",
        picture: sketch(
            [{ x: 0.39, y: 0.34, w: 0.22, h: 0.32 }],
            [
                { x: 0.11, y: 0.34, w: 0.22, h: 0.32 },
                { x: 0.67, y: 0.34, w: 0.22, h: 0.32 },
            ],
        ),
    },
    { title: "Shortcuts", hint: "Keys for everything", page: "shortcuts", picture: icon("keyboard") },
    { title: "Power", hint: "Sleep, lid, power button", page: "power", picture: icon("bedtime") },
    { title: "System", hint: "Programs and hardware", page: "system", picture: icon("computer") },
]

function Tile({ title, hint, page, picture, size }: TileInfo & { size: Accessor<number> }) {
    return (
        <button class="home-tile" widthRequest={size} heightRequest={size} onClicked={() => goOn(page)}>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={2}>
                <box vexpand halign={Gtk.Align.CENTER} valign={Gtk.Align.CENTER}>
                    {picture()}
                </box>
                <label class="home-title" label={title} ellipsize={3} maxWidthChars={1} hexpand />
                <label class="hint home-hint" label={hint} yalign={0} wrap justify={Gtk.Justification.CENTER} lines={2} ellipsize={3} maxWidthChars={1} hexpand />
            </box>
        </button>
    )
}

/** For experts, so it stays apart from the squares, like in the list of pages. */
function EditorTile() {
    return (
        <button class="home-tile" heightRequest={WIDE_HEIGHT} onClicked={() => goOn("editor")}>
            <box spacing={14} halign={Gtk.Align.CENTER}>
                <Icon name="format_paint" size={32} class="accent" />
                <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER}>
                    <label class="home-title" label="Theme editor" xalign={0} />
                    <label class="hint" label="Your own themes, with CSS" xalign={0} />
                </box>
            </box>
        </button>
    )
}

/** `height` is that of the window. All squares fit into it, unless the screen is very small. */
export default function HomePage({ height }: { height: Accessor<number> }) {
    const rows = Math.ceil(TILES.length / COLUMNS)
    const size = createComputed(() => Math.max(170, Math.floor((height() - AROUND - WIDE_HEIGHT - GAP * rows) / rows)))
    return (
        <scrolledwindow hexpand vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={GAP} halign={Gtk.Align.CENTER} valign={Gtk.Align.CENTER}>
                {Array.from({ length: rows }, (_, row) => (
                    <box spacing={GAP}>
                        {TILES.slice(row * COLUMNS, (row + 1) * COLUMNS).map((tile) => (
                            <Tile {...tile} size={size} />
                        ))}
                    </box>
                ))}
                <EditorTile />
            </box>
        </scrolledwindow>
    )
}
