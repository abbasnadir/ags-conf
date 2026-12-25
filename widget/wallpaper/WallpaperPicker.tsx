import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { Popup, closePopup } from "../../lib/popup"
import { Icon } from "../../lib/icons"
import { settings } from "../../lib/settings"
import { thumbnail } from "../../lib/image"
import { runTool } from "../../lib/tools"
import { expandHome } from "../../lib/util"
import { wallpapers, refreshWallpapers, setWallpaper, randomWallpaper } from "../../services/wallpaper"
import { generating, regenerate, setMode } from "../../services/theme"
import { Flow } from "../settings/common"
import { Segmented } from "../sidebar/common"

export const SCHEMES = [
    { id: "scheme-tonal-spot", label: "Soft" },
    { id: "scheme-vibrant", label: "Vivid" },
    { id: "scheme-expressive", label: "Mixed" },
    { id: "scheme-monochrome", label: "Grey" },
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
            {() => (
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
                        <Flow items={wallpapers} minPerLine={3} perLine={3} spacing={10}>
                            {(path) => <Thumb path={path} />}
                        </Flow>
                    </scrolledwindow>
                    <label
                        class="dim empty-label"
                        visible={wallpapers((w) => w.length === 0)}
                        label={settings.wallpaper.directory.get((d) => `No images in ${d}`)}
                    />

                    <box spacing={12} homogeneous>
                        <Segmented
                            options={[
                                { id: "dark", label: "Dark", icon: "dark_mode" },
                                { id: "light", label: "Light", icon: "light_mode" },
                            ]}
                            value={settings.theme.mode.get}
                            onSelect={(m) => setMode(m as "dark" | "light")}
                        />
                        <Segmented
                            options={SCHEMES}
                            value={settings.theme.scheme.get}
                            onSelect={(id) => {
                                settings.theme.scheme.set(id)
                                regenerate()
                            }}
                        />
                    </box>
                </box>
            )}
        </Popup>
    )
}
