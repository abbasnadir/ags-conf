// Wallpaper picker.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createState, onCleanup } from "gnim"
import { pictureStyle, thumbnail } from "../../shared/lib/pictures/image"
import { runTool } from "../../shared/lib/tools"
import { expandHome } from "../../shared/lib/util"
import { generating, SCHEMES } from "../../shared/services/look/palette"
import { regenerate, setMode } from "../../shared/services/look/theme"
import { randomWallpaper, refreshWallpapers, setWallpaper, shownWallpaper, wallpapers } from "../../shared/services/look/wallpaper"
import { activeTheme } from "../../shared/services/look/themes/active-theme"
import { hasChanges, undoLook } from "../../shared/services/look/themes/theme-in-use"
import { closePopup } from "../../shared/services/popups"
import { saveLook } from "../../shared/services/windows"
import { settings } from "../../shared/settings/options"
import { Flow } from "../../shared/ui/Flow"
import { Icon } from "../../shared/ui/Icon"
import { Popup } from "../../shared/ui/Popup"
import { Segmented } from "../../shared/ui/Segmented"

function Thumb({ path }: { path: string }) {
    // Thumbnails are generated lazily on idle so opening the picker never stalls.
    const [thumb, setThumb] = createState("")
    const load = () => GLib.idle_add(GLib.PRIORITY_LOW, () => (setThumb(thumbnail(path)), GLib.SOURCE_REMOVE))
    load()
    // The picture may have been edited.
    onCleanup(wallpapers.subscribe(load))
    const name = GLib.path_get_basename(path)

    return (
        <button
            class={shownWallpaper((c) => `wallpaper-thumb ${c === path ? "active" : ""}`)}
            tooltipText={name}
            onClicked={() => setWallpaper(path)}
        >
            <overlay>
                <box
                    class="wallpaper-image"
                    widthRequest={208}
                    heightRequest={117}
                    css={thumb(pictureStyle)}
                />
                <box
                    $type="overlay"
                    class="wallpaper-check"
                    halign={Gtk.Align.END}
                    valign={Gtk.Align.START}
                    visible={shownWallpaper((c) => c === path)}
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

                    <box class="changes-bar changed" spacing={8} visible={hasChanges}>
                        <label hexpand xalign={0} ellipsize={3} label={activeTheme((t) => `Changes to “${t.name}” aren't saved`)} />
                        <button class="pill-button" onClicked={undoLook}>
                            <label label="Undo" />
                        </button>
                        <button class="pill-button primary" onClicked={saveLook}>
                            <label label="Save" />
                        </button>
                    </box>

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
