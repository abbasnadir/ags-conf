// Rows to pick a picture.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState } from "gnim"
import { pictureStyle, thumbnail } from "../../../shared/lib/pictures/image"
import { refreshWallpapers, wallpapers } from "../../../shared/services/look/wallpaper"
import { closePopup, openPopup } from "../../../shared/services/popups"
import { Option } from "../../../shared/settings/store"
import { SurfaceOptions } from "../../../shared/settings/surfaces"
import { Surface } from "../../../shared/settings/types"
import { Flow } from "../../../shared/ui/Flow"
import { currentPlace } from "../nav"
import { hasThemePicture } from "../picture-places"
import { ChoiceRow, percent, SliderRow } from "./controls"
import { Disclosure, Visible } from "./layout"

/** Opens a file dialog. The settings window has to make room, because it covers everything. */
export async function choosePicture(): Promise<string | null> {
    closePopup("settings")
    const images = new Gtk.FileFilter({ name: "Pictures" })
    images.add_pixbuf_formats()
    const dialog = new Gtk.FileDialog({ title: "Choose a picture", defaultFilter: images })
    return new Promise((resolve) => {
        dialog.open(null, null, (_, res) => {
            let path: string | null = null
            try {
                path = dialog.open_finish(res)?.get_path() ?? null
            } catch {
                /* cancelled */
            }
            openPopup("settings", currentPlace())
            resolve(path)
        })
    })
}

const [NONE] = createState("None")

/** None, the wallpaper, one from the wallpaper list or any file. `none` says what is there without one. `children` are shown below the choice. */
export function PictureRow({ title, image, none = NONE, children }: { title: string; image: Option<string>; none?: Accessor<string>; children?: JSX.Element | JSX.Element[] }) {
    /** There can be hundreds, so they wait until somebody looks. */
    const [opened, setOpened] = createState(false)
    const chip = (id: string, label: string | Accessor<string>) => (
        <button class={image.get((v) => `chip ${v === id ? "active" : ""}`)} onClicked={() => image.set(id)}>
            <label label={label} />
        </button>
    )
    const name = (v: string) => (v === "wallpaper" ? "Wallpaper" : (v.split("/").pop() ?? v))
    return (
        <Disclosure
            title={title}
            end={(<label class="row-value" label={createComputed(() => (image() ? name(image()) : none()))} ellipsize={3} maxWidthChars={28} />) as JSX.Element}
            onOpen={() => {
                setOpened(true)
                refreshWallpapers()
            }}
        >
            <box spacing={6}>
                {chip("", none)}
                {chip("wallpaper", "Current wallpaper")}
                <button class="chip" onClicked={() => choosePicture().then((path) => path && image.set(path))}>
                    <label label="Choose a file…" />
                </button>
            </box>
            <Flow items={createComputed(() => (opened() ? wallpapers() : []))} minPerLine={8} perLine={8}>
                {(path) => (
                    <button
                        class={image.get((v) => `picture-choice ${v === path ? "active" : ""}`)}
                        css={pictureStyle(thumbnail(path))}
                        heightRequest={44}
                        tooltipText={name(path)}
                        onClicked={() => image.set(path)}
                    />
                )}
            </Flow>
            {children as JSX.Element}
        </Disclosure>
    )
}

/** How a picture is drawn on a background */
export function ImageOptions({ options: { image, strength, blur, fit } }: { options: SurfaceOptions }) {
    const hasImage: Visible = image.get((v) => v !== "")
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={10} visible={hasImage}>
            <SliderRow title="Strength" option={strength} min={0.05} max={1} step={0.05} format={percent} />
            <SliderRow title="Blur" option={blur} min={0} max={5} step={1} format={(v) => (v ? String(v) : "Off")} />
            <ChoiceRow
                title="Size"
                option={fit}
                options={[
                    { id: "cover", label: "Fill" },
                    { id: "contain", label: "Show all of it" },
                    { id: "tile", label: "Repeat" },
                ]}
            />
        </box>
    )
}

/** A picture for a background. The theme can have one there too. */
export function ImageRow({ title, id, options }: { title: string; id: Surface; options: SurfaceOptions }) {
    const none = createComputed(() => (hasThemePicture(id) ? "From the theme" : "None"))
    return (
        <PictureRow title={title} image={options.image} none={none}>
            <ImageOptions options={options} />
        </PictureRow>
    )
}
