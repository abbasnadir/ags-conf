// Customize > Personalization.
import { Gtk } from "ags/gtk4"
import { generating, SCHEMES } from "../../../../shared/services/look/palette"
import { applyLook, switchMode } from "../../../../shared/services/look/saved-themes"
import { regenerate } from "../../../../shared/services/look/theme"
import { settings } from "../../../../shared/settings/options"
import { Segmented } from "../../../../shared/ui/Segmented"
import { goOn, goTo } from "../../nav"
import { UndoButton } from "../../rows/UndoButton"
import { percent, px, SliderRow, SwitchRow, TextRow } from "../../rows/controls"
import { LinkRow, Page, Row, Section } from "../../rows/layout"
import { Animations } from "./Animations"
import { ColorEditor } from "./ColorEditor"
import { theme, Themes } from "./Themes"
import { wallpaperName, WallpaperScreen } from "./Wallpaper"

const { corners } = settings

export const themeScreens = ["wallpaper"]
export const ThemeScreen = () => <WallpaperScreen />

export default function ThemePage() {
    return (
        <Page
            title="Personalization"
            hint="Colors, shapes and text of the whole shell"
            end={(<UndoButton />) as JSX.Element}
        >
            <Themes />
            <Section>
                <LinkRow title="Wallpaper" hint={wallpaperName} icon="wallpaper" onClicked={() => goTo("theme/wallpaper")} />
                <LinkRow title="Custom CSS" hint="Your own styles, for experts" icon="code" onClicked={() => goOn("css")} />
            </Section>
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
                <SwitchRow title="Use the colors in other apps" hint="kitty and the window borders of Hyprland" option={theme.applyToApps} />
            </Section>
            <Section title="Shape and text">
                <SliderRow title="Roundness" option={theme.roundness} min={0} max={1.4} step={0.05} format={percent} />
                <SliderRow title="Text size" option={theme.fontScale} min={0.8} max={1.3} step={0.05} format={percent} />
                <TextRow title="Font" hint="Name of an installed font" option={theme.font} placeholder="Google Sans Flex" width={24} />
                <SwitchRow title="Rounded screen corners" option={corners.enabled} />
                <SliderRow title="Size of the screen corners" option={corners.radius} min={6} max={40} step={1} format={px} visible={corners.enabled.get} />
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
