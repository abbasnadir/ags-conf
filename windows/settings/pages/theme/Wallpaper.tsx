// Customize > Themes > Wallpaper: the picture on the desktop, and the window to pick one.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createComputed } from "gnim"
import { pictureStyle, thumbnail } from "../../../../shared/lib/image"
import { currentTool } from "../../../../shared/lib/tools"
import { exists, expandHome } from "../../../../shared/lib/util"
import { activeTheme, hasVersions } from "../../../../shared/services/look/active-theme"
import { scopeOf } from "../../../../shared/services/look/theme-in-use"
import { groupCalled } from "../../../../shared/settings/scopes"
import { openPopup } from "../../../../shared/services/popups"
import { settings } from "../../../../shared/settings/options"
import { goBack } from "../../nav"
import { SurfaceButtons, SurfaceRows } from "../../rows/SurfaceRows"
import { ChipsRow, ChoiceRow, SwitchRow, TextRow } from "../../rows/controls"
import { Page, Row, Section } from "../../rows/layout"
import { ScopeButton } from "../../rows/ScopeButton"

const { current, perMode, directory, fit, transition, every } = settings.wallpaper
export const wallpaperName = current.get((path) => GLib.path_get_basename(path))

export function WallpaperScreen() {
    return (
        <Page title="Wallpaper" icon="wallpaper" onBack={goBack} end={(<SurfaceButtons ids={["wallpaper"]} />) as JSX.Element}>
            <Section title="Picture" end={(<ScopeButton id="wallpaper" />) as JSX.Element}>
                <Row title="Current wallpaper" hint={wallpaperName}>
                    <box class="wallpaper-preview" valign={Gtk.Align.CENTER} css={current.get((path) => pictureStyle(thumbnail(path)))} />
                    <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => openPopup("wallpaper")}>
                        <label label="Change" />
                    </button>
                </Row>
                <SwitchRow
                    title="Another wallpaper in dark and light mode"
                    hint="A wallpaper that you choose is then only for the mode that you use now."
                    option={perMode}
                    visible={createComputed(() => hasVersions(activeTheme()) && scopeOf(groupCalled("wallpaper")) === "theme")}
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
                <TextRow
                    title="Folder"
                    option={directory}
                    parse={(text) => (exists(expandHome(text.trim())) ? text.trim() : null)}
                />
            </Section>
            <Section title="Changing by itself">
                <ChipsRow
                    title="Pick another wallpaper"
                    option={every}
                    options={[
                        { id: "never", label: "Never" },
                        { id: "15", label: "Every 15 minutes" },
                        { id: "60", label: "Every hour" },
                        { id: "180", label: "Every 3 hours" },
                        { id: "1440", label: "Every day" },
                    ]}
                />
                <ChipsRow
                    title="Transition"
                    option={transition}
                    options={["grow", "fade", "wipe", "wave", "random", "none"].map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) }))}
                    visible={/^[as]www$/.test(currentTool("wallpaper")?.id ?? "")}
                />
            </Section>
            <SurfaceRows id="wallpaper" name="Window to pick one" />
        </Page>
    )
}
