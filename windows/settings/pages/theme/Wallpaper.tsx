// Picture on the desktop, and changing it automatically.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { pictureStyle, thumbnail } from "../../../../shared/lib/image"
import { currentTool } from "../../../../shared/lib/tools"
import { exists, expandHome } from "../../../../shared/lib/util"
import { openPopup } from "../../../../shared/services/popups"
import { settings } from "../../../../shared/settings/options"
import { ChipsRow, ChoiceRow, TextRow } from "../../rows/controls"
import { Disclosure, Row, Section } from "../../rows/layout"

export function Wallpaper() {
    const { current, directory, fit, transition, every } = settings.wallpaper
    return (
        <Section title="Wallpaper">
            <Row title="Picture" hint={current.get((path) => GLib.path_get_basename(path))}>
                <box
                    class="wallpaper-preview"
                    valign={Gtk.Align.CENTER}
                    css={current.get((path) => pictureStyle(thumbnail(path)))}
                />
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => openPopup("wallpaper")}>
                    <label label="Change" />
                </button>
            </Row>
            <Disclosure title="Folder, size and changing by itself">
                <ChipsRow
                    title="Pick another one"
                    option={every}
                    options={[
                        { id: "never", label: "Never" },
                        { id: "15", label: "Every 15 minutes" },
                        { id: "60", label: "Every hour" },
                        { id: "180", label: "Every 3 hours" },
                        { id: "1440", label: "Every day" },
                    ]}
                />
                <TextRow
                    title="Folder"
                    option={directory}
                    parse={(text) => (exists(expandHome(text.trim())) ? text.trim() : null)}
                />
                <ChoiceRow
                    title="Size"
                    option={fit}
                    options={[
                        { id: "fill", label: "Fill the screen" },
                        { id: "fit", label: "Show all of it" },
                        { id: "center", label: "Original" },
                    ]}
                />
                <ChipsRow
                    title="Transition"
                    option={transition}
                    options={["grow", "fade", "wipe", "wave", "random", "none"].map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) }))}
                    visible={/^[as]www$/.test(currentTool("wallpaper")?.id ?? "")}
                />
            </Disclosure>
        </Section>
    )
}
