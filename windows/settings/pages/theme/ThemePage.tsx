// Customize > Look.
import { Gtk } from "ags/gtk4"
import { generating, SCHEMES } from "../../../../shared/services/look/palette"
import { applyLook, switchMode, undoLook, undoName } from "../../../../shared/services/look/saved-themes"
import { regenerate } from "../../../../shared/services/look/theme"
import { settings } from "../../../../shared/settings/options"
import { Icon } from "../../../../shared/ui/Icon"
import { Segmented } from "../../../../shared/ui/Segmented"
import { percent, SliderRow, SwitchRow, TextRow } from "../../rows/controls"
import { Page, Row, Section } from "../../rows/layout"
import { Animations } from "./Animations"
import { ColorEditor } from "./ColorEditor"
import { theme, Themes } from "./Themes"

export default function ThemePage() {
    return (
        <Page
            title="Look"
            hint="Colors, shapes and text of the whole shell"
            end={
                (
                    <button class="pill-button" valign={Gtk.Align.CENTER} visible={undoName((n) => n !== "")} onClicked={undoLook}>
                        <box spacing={6}>
                            <Icon name="undo" size={16} />
                            <label label={undoName((n) => `Undo ${n}`)} ellipsize={3} maxWidthChars={24} />
                        </box>
                    </button>
                ) as JSX.Element
            }
        >
            <Themes />
            <Section title="Colors">
                <Row title="Mode">
                    <box class="compact-choice" valign={Gtk.Align.CENTER}>
                        <Segmented
                            options={[
                                { id: "dark", label: "Dark", icon: "dark_mode" },
                                { id: "light", label: "Light", icon: "light_mode" },
                            ]}
                            value={theme.mode.get}
                            onSelect={switchMode}
                        />
                    </box>
                </Row>
                <Row title="Style" hint="How colors are made from the wallpaper" visible={theme.source.get((s) => s === "wallpaper")}>
                    <box class="compact-choice" valign={Gtk.Align.CENTER}>
                        <Segmented
                            options={SCHEMES}
                            value={theme.scheme.get}
                            sensitive={generating((g) => !g)}
                            onSelect={(id) => {
                                theme.scheme.set(id)
                                regenerate()
                            }}
                        />
                    </box>
                </Row>
                <ColorEditor />
            </Section>
            <Section title="Shape and text">
                <SliderRow title="Roundness" option={theme.roundness} min={0} max={1.4} step={0.05} format={percent} />
                <SliderRow title="Text size" option={theme.fontScale} min={0.8} max={1.3} step={0.05} format={percent} />
                <TextRow title="Font" hint="Name of an installed font" option={theme.font} placeholder="Google Sans Flex" width={24} />
                <SwitchRow title="Rounded screen corners" option={settings.corners.enabled} />
            </Section>
            <Animations />
            <button
                class="pill-button wide"
                halign={Gtk.Align.START}
                onClicked={() =>
                    applyLook("reset", {
                        "theme.mode": "dark",
                        "theme.scheme": "scheme-tonal-spot",
                        "theme.source": "wallpaper",
                        "theme.overrides": {},
                        "theme.roundness": 1,
                        "theme.barOpacity": 0.4,
                        "theme.panelOpacity": 0.97,
                        "theme.font": "",
                        "theme.fontScale": 1,
                        "theme.pictures": {},
                        "ai.look.background": "",
                        "ai.look.opacity": 0.97,
                        "ai.look.radius": 24,
                    })
                }
            >
                <label label="Reset the look" />
            </button>
        </Page>
    )
}
