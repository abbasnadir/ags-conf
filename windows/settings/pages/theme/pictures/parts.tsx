// What the rows of all pictures have in common.
import { Gtk } from "ags/gtk4"
import GdkPixbuf from "gi://GdkPixbuf"
import { Accessor, createComputed } from "gnim"
import { isPicture, pictureStyle, thumbnail } from "../../../../../shared/lib/image"
import { activeTheme } from "../../../../../shared/services/look/active-theme"
import { settings } from "../../../../../shared/settings/options"
import { Icon } from "../../../../../shared/ui/Icon"
import { choosePicture } from "../../../rows/ImageRow"
import { Row, Visible } from "../../../rows/layout"
import { editTheme } from "../own-themes"

export function Small({ icon, tip, sensitive = true, visible = true, onClicked }: { icon: string; tip: string; sensitive?: Visible; visible?: Visible; onClicked: () => void }) {
    return (
        <button class="icon-button small" tooltipText={tip} sensitive={sensitive} visible={visible} valign={Gtk.Align.CENTER} onClicked={onClicked}>
            <Icon name={icon} size={18} />
        </button>
    )
}

export const Pill = ({ label, onClicked }: { label: string; onClicked: () => void }) => (
    <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={onClicked}>
        <label label={label} />
    </button>
)

export const fileName = (path: string) => (path === "wallpaper" ? "The wallpaper" : (path.split("/").pop() ?? path))

/** Most are shown whole. Of a long strip, only a line would be left. */
function previewStyle(path: string) {
    const [, width, height] = isPicture(path) ? GdkPixbuf.Pixbuf.get_file_info(path) : [null, 0, 0]
    return width > height * 4 ? `${pictureStyle(path)} background-size: cover;` : pictureStyle(thumbnail(path))
}

export const Preview = ({ image }: { image: Accessor<string> }) => {
    const path = createComputed(() => (image() === "wallpaper" ? settings.wallpaper.current() : image()))
    return (<box class="picture-preview" valign={Gtk.Align.CENTER} css={path(previewStyle)} />) as JSX.Element
}

export const FileName = ({ image }: { image: Accessor<string> }) =>
    (<label class="row-value" label={image(fileName)} ellipsize={3} maxWidthChars={24} />) as JSX.Element

/** `onReset` is for those that came with the theme and were changed. */
export function Buttons({
    isOfTheme,
    isChanged,
    onPick,
    onReset,
    onDelete,
    children,
}: {
    isOfTheme: Visible
    isChanged: Visible
    onPick: (image: string) => void
    onReset: () => void
    onDelete: () => void
    children?: JSX.Element | JSX.Element[]
}) {
    return (
        <box spacing={6}>
            <Pill label="Another picture…" onClicked={() => void choosePicture().then((path) => path && onPick(path))} />
            <box hexpand />
            {children as JSX.Element}
            <Small icon="restart_alt" tip="As it came with the theme" visible={isChanged} onClicked={onReset} />
            <Small icon="code" tip="Edit the CSS of the theme" visible={isOfTheme} onClicked={() => editTheme(activeTheme.peek().id)} />
            <Small icon="delete" tip="Delete" onClicked={onDelete} />
        </box>
    )
}

/** One of the theme that was deleted */
export const Deleted = ({ title, image, onReset }: { title: string | Accessor<string>; image: Accessor<string>; onReset: () => void }) => (
    <Row title={title} hint="It came with the theme, and you deleted it." start={<Preview image={image} /> as JSX.Element}>
        <Pill label="Bring back" onClicked={onReset} />
    </Row>
)
