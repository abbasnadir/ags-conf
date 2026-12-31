// Customize > Personalization.
import { Gtk } from "ags/gtk4"
import { USUAL_WEIGHT } from "../../../../shared/services/look/fonts"
import { generating, SCHEMES } from "../../../../shared/services/look/palette"
import { applyLook, switchMode } from "../../../../shared/services/look/saved-themes"
import { systemFont, terminalFont } from "../../../../shared/services/look/system-fonts"
import { regenerate } from "../../../../shared/services/look/theme"
import { settings } from "../../../../shared/settings/options"
import { Segmented } from "../../../../shared/ui/Segmented"
import { goOn, goTo } from "../../nav"
import { FontRow } from "../../rows/FontRow"
import { UndoButton } from "../../rows/UndoButton"
import { percent, px, SliderRow, SwitchRow } from "../../rows/controls"
import { LinkRow, Page, Row, Section } from "../../rows/layout"
import { Animations } from "./Animations"
import { ColorEditor } from "./ColorEditor"
import { ReadyThemes, theme, YourThemes } from "./Themes"
import { wallpaperName, WallpaperScreen } from "./Wallpaper"

const { corners } = settings

export const themeScreens = ["wallpaper"]
export const ThemeScreen = () => <WallpaperScreen />

const points = (v: number) => `${v} pt`

export default function ThemePage() {
    return (
        <Page
            title="Personalization"
            end={(<UndoButton />) as JSX.Element}
        >
            <ReadyThemes />
            <YourThemes />
            <Section>
                <LinkRow title="Wallpaper" hint={wallpaperName} icon="wallpaper" onClicked={() => goTo("theme/wallpaper")} />
                <LinkRow title="Theme editor" icon="format_paint" onClicked={() => goOn("editor")} />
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
                <Row title="Colors from the wallpaper" visible={theme.source.get((s) => s === "wallpaper")}>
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
                <SwitchRow title="Use the colors in other apps" hint="This also changes the colors of kitty and your window borders." option={theme.applyToApps} />
            </Section>
            <Section title="Shape and text">
                <SliderRow title="Roundness" option={theme.roundness} min={0} max={1.4} step={0.05} format={percent} />
                <FontRow
                    title="Shell font"
                    option={theme.font}
                    usual="Google Sans Flex"
                    size={{ option: theme.fontScale, usual: 1, min: 0.8, max: 1.3, step: 0.05, format: percent }}
                    weight={{ option: theme.fontWeight, reset: "", usual: USUAL_WEIGHT }}
                    italic={theme.fontItalic}
                />
                <FontRow
                    title="System font"
                    hint="Your other apps use this font, except for those with a font setting of their own. Some open apps only change when you restart them."
                    option={systemFont.family}
                    usual={systemFont.usual.family}
                    size={{ option: systemFont.size, usual: systemFont.usual.size, min: 6, max: 24, step: 0.5, format: points }}
                    weight={{ option: systemFont.weight, reset: "", usual: 400 }}
                    italic={systemFont.italic}
                    visible={systemFont.canSet}
                />
                <FontRow
                    title="Terminal font"
                    hint="Terminals give every letter the same width. With a font that isn't made for this, there are gaps between letters, and some can overlap or be cut off. Many terminals have their own setting for the size. Open terminals can take half a minute to change, and some need a restart."
                    option={terminalFont.family}
                    usual={terminalFont.usual.family}
                    size={{ option: terminalFont.size, usual: terminalFont.usual.size, min: 6, max: 24, step: 0.5, format: points }}
                    weight={{ option: terminalFont.weight, reset: "", usual: 400 }}
                    italic={terminalFont.italic}
                    visible={terminalFont.canSet}
                    even
                />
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
                        "theme.fontWeight": "",
                        "theme.fontItalic": false,
                        "theme.fontScale": 1,
                        "theme.style": "",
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
