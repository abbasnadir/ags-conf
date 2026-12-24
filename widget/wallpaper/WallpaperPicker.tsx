import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { For, createState } from "gnim"
import { Popup, closePopup } from "../../lib/popup"
import { Icon } from "../../lib/icons"
import { settings } from "../../lib/settings"
import { runTool } from "../../lib/tools"
import { expandHome } from "../../lib/util"
import { wallpapers, refreshWallpapers, setWallpaper, thumbnail, randomWallpaper } from "../../services/wallpaper"
import { generating, regenerate, setMode } from "../../services/theme"
import { Segmented } from "../sidebar/common"

export const SCHEMES = [
    { id: "scheme-tonal-spot", label: "Tonal" },
    { id: "scheme-vibrant", label: "Vibrant" },
    { id: "scheme-expressive", label: "Expressive" },
    { id: "scheme-content", label: "Content" },
    { id: "scheme-fidelity", label: "Fidelity" },
    { id: "scheme-rainbow", label: "Rainbow" },
    { id: "scheme-fruit-salad", label: "Fruit salad" },
    { id: "scheme-monochrome", label: "Mono" },
]

function Thumb({ path }: { path: string }) {
    // Thumbnails are generated lazily on idle so opening the picker never stalls.
    const [thumb, setThumb] = createState("")
    GLib.idle_add(GLib.PRIORITY_LOW, () => (setThumb(thumbnail(path)), GLib.SOURCE_REMOVE))
    const name = GLib.path_get_basename(path)

    return (
        <button
            class={settings.wallpaper.current.get((c) => `wallpaper-thumb ${c === path ? "active" : ""}`)}
            tooltipText={name}
            onClicked={() => setWallpaper(path)}
        >
            <overlay>
                <box
                    class="wallpaper-image"
                    widthRequest={208}
                    heightRequest={117}
                    css={thumb((t) => (t ? `background-image: url("file://${t}");` : ""))}
                />
                <box
                    $type="overlay"
                    class="wallpaper-check"
                    halign={Gtk.Align.END}
                    valign={Gtk.Align.START}
                    visible={settings.wallpaper.current.get((c) => c === path)}
                >
                    <Icon name="check" size={16} />
                </box>
            </overlay>
        </button>
    )
}

export default function WallpaperPicker() {
    return (
        <Popup name="wallpaper" layout="top-center" dim onOpen={() => refreshWallpapers()}>
            <box class="wallpaper-picker" orientation={Gtk.Orientation.VERTICAL} spacing={12} widthRequest={720}>
                <box spacing={8}>
                    <Icon name="palette" size={22} class="accent" />
                    <label class="popup-title" label="Wallpaper & colors" hexpand halign={Gtk.Align.START} />
                    <box visible={generating} spacing={6}>
                        <Gtk.Spinner spinning />
                        <label class="dim" label="Generating palette…" />
                    </box>
                    <button class="pill-button" onClicked={() => randomWallpaper()}>
                        <box spacing={4}>
                            <Icon name="shuffle" size={16} />
                            <label label="Random" />
                        </box>
                    </button>
                    <button
                        class="pill-button"
                        onClicked={() => {
                            closePopup("wallpaper")
                            runTool("files", { path: expandHome(settings.wallpaper.directory.peek()) })
                        }}
                    >
                        <box spacing={4}>
                            <Icon name="folder_open" size={16} />
                            <label label="Folder" />
                        </box>
                    </button>
                </box>

                <scrolledwindow
                    class="wallpaper-scroll"
                    hscrollbarPolicy={Gtk.PolicyType.NEVER}
                    minContentHeight={290}
                    maxContentHeight={420}
                    propagateNaturalHeight
                >
                    <Gtk.FlowBox
                        class="wallpaper-grid"
                        maxChildrenPerLine={3}
                        minChildrenPerLine={3}
                        columnSpacing={10}
                        rowSpacing={10}
                        homogeneous
                        selectionMode={Gtk.SelectionMode.NONE}
                    >
                        <For each={wallpapers}>{(path) => <Thumb path={path} />}</For>
                    </Gtk.FlowBox>
                </scrolledwindow>
                <label
                    class="dim empty-label"
                    visible={wallpapers((w) => w.length === 0)}
                    label={settings.wallpaper.directory.get((d) => `No images in ${d}`)}
                />

                <box spacing={12}>
                    <box orientation={Gtk.Orientation.VERTICAL} spacing={6} hexpand>
                        <label class="section-label" label="Appearance" halign={Gtk.Align.START} />
                        <Segmented
                            options={[
                                { id: "dark", label: "Dark", icon: "dark_mode" },
                                { id: "light", label: "Light", icon: "light_mode" },
                            ]}
                            value={settings.theme.mode.get}
                            onSelect={(m) => setMode(m as "dark" | "light")}
                        />
                    </box>
                </box>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={6}>
                    <label class="section-label" label="Color style" halign={Gtk.Align.START} />
                    <Gtk.FlowBox
                        class="scheme-chips"
                        selectionMode={Gtk.SelectionMode.NONE}
                        maxChildrenPerLine={8}
                        columnSpacing={6}
                        rowSpacing={6}
                    >
                        {SCHEMES.map((s) => (
                            <button
                                class={settings.theme.scheme.get((cur) => `chip ${cur === s.id ? "active" : ""}`)}
                                onClicked={() => {
                                    settings.theme.scheme.set(s.id)
                                    regenerate()
                                }}
                            >
                                <label label={s.label} />
                            </button>
                        ))}
                    </Gtk.FlowBox>
                </box>
            </box>
        </Popup>
    )
}
