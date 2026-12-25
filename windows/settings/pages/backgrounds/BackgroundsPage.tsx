// Customize > Backgrounds: the wallpaper, and color, picture and shape of every part of the shell.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createComputed, With } from "gnim"
import { pictureStyle, thumbnail } from "../../../../shared/lib/image"
import { currentTool } from "../../../../shared/lib/tools"
import { exists, expandHome } from "../../../../shared/lib/util"
import { openPopup } from "../../../../shared/services/popups"
import { hasBar } from "../../../../shared/settings/bar"
import { settings } from "../../../../shared/settings/options"
import { isChanged, SurfaceInfo, surfaceInfo, SURFACES } from "../../../../shared/settings/surfaces"
import { Surface } from "../../../../shared/settings/types"
import { Flow } from "../../../../shared/ui/Flow"
import { Icon } from "../../../../shared/ui/Icon"
import { detailOf, goTo } from "../../nav"
import { ChipsRow, ChoiceRow, TextRow } from "../../rows/controls"
import { Block, Disclosure, Page, Row, Section } from "../../rows/layout"
import { SurfaceDetail } from "./SurfaceDetail"

const selected = detailOf<Surface>("backgrounds")

function Wallpaper() {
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
            <Disclosure title="Folder, size and transition">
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

function Part({ id }: { id: Surface }) {
    const { label, icon } = surfaceInfo(id)
    const changed = createComputed(() => isChanged(id))
    return (
        <button class="layout-chip part-chip" onClicked={() => goTo(`backgrounds/${id}`)}>
            <box spacing={10}>
                <Icon name={icon} size={18} class="dim" />
                <label label={label} hexpand xalign={0} ellipsize={3} />
                <box class="changed-dot" valign={Gtk.Align.CENTER} tooltipText="Changed" visible={changed} />
            </box>
        </button>
    )
}

/** A bar without items isn't there, so there is nothing to change. */
const isThere = ({ id }: SurfaceInfo) => (id === "top" || id === "bottom" ? hasBar(id)() : true)

export default function BackgroundsPage() {
    return (
        <box>
            <Page title="Backgrounds" hint="Click a part to change its color, picture, opacity and shape" visible={selected((s) => s === null)}>
                <Wallpaper />
                {SURFACES.map(({ title, parts }) => (
                    <Section title={title}>
                        <Block>
                            <Flow items={createComputed(() => parts.filter(isThere).map((p) => p.id))} minPerLine={3} perLine={3}>
                                {(id) => <Part id={id as Surface} />}
                            </Flow>
                        </Block>
                    </Section>
                ))}
            </Page>
            <box visible={selected((s) => s !== null)} hexpand>
                <With value={selected}>{(id) => id && surfaceInfo(id) && <SurfaceDetail id={id} />}</With>
            </box>
        </box>
    )
}
