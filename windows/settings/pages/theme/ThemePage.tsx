// Customize > Themes: choosing a theme, and everything that is about the whole shell. What is in one theme is in ThemeScreen.tsx.
import { Gtk } from "ags/gtk4"
import { activeTheme, isFromWallpaper } from "../../../../shared/services/look/themes/active-theme"
import { USUAL_WEIGHT } from "../../../../shared/services/look/fonts/fonts"
import { generating, SCHEMES } from "../../../../shared/services/look/palette"
import { systemFont, terminalFont } from "../../../../shared/services/look/fonts/system-fonts"
import { regenerate } from "../../../../shared/services/look/theme"
import { resetLook } from "../../../../shared/services/look/themes/theme-in-use"
import { settings } from "../../../../shared/settings/options"
import { Segmented } from "../../../../shared/ui/Segmented"
import { tell } from "../../feedback"
import { goTo } from "../../nav"
import { FontRow } from "../../rows/FontRow"
import { ScopeButton } from "../../rows/ScopeButton"
import { ChoiceRow, percent, px, SliderRow, SwitchRow } from "../../rows/controls"
import { LinkRow, Page, Row, Section } from "../../rows/layout"
import { ExamplesScreen } from "../editor/Examples"
import { isStyle } from "../editor/state"
import { StyleEditor } from "../editor/StyleEditor"
import { Animations } from "./Animations"
import { AllStyles, StylesRow, Tools } from "./AllStyles"
import { ColorEditor } from "./ColorEditor"
import { editTheme } from "./own-themes"
import { PicturesScreen } from "./pictures/PicturesScreen"
import { ScopesScreen } from "./ScopesScreen"
import { ReadyThemes, theme, YourThemes } from "./Themes"
import { ThemeScreen } from "./ThemeScreen"
import { wallpaperName, WallpaperScreen } from "./Wallpaper"

const { corners, animations } = settings

const SCREENS: Record<string, () => JSX.Element> = { wallpaper: WallpaperScreen, all: AllStyles, examples: ExamplesScreen, scopes: ScopesScreen, pictures: PicturesScreen }
/** Those that the search can build */
export const themeScreens = Object.keys(SCREENS)
export const ThemeDetail = ({ id }: { id: string }) => (Object.hasOwn(SCREENS, id) ? SCREENS[id]() : isStyle(id) ? <StyleEditor id={id} /> : <ThemeScreen id={id} />)

const points = (v: number) => `${v} pt`

export default function ThemePage() {
    return (
        <Page title="Themes">
            <ReadyThemes />
            <YourThemes />
            <Section title="This theme">
                <LinkRow title="Wallpaper" hint={wallpaperName} icon="wallpaper" onClicked={() => goTo("theme/wallpaper")} />
                <LinkRow title="Pictures" hint="All of them, by where you see them" icon="image" onClicked={() => goTo("theme/pictures")} />
                <LinkRow
                    title={activeTheme((t) => `CSS and files of “${t.name}”`)}
                    hint="To write styles yourself"
                    icon="code"
                    visible={activeTheme((t) => !isFromWallpaper(t))}
                    onClicked={() => editTheme(activeTheme.peek().id)}
                />
            </Section>
            <Section title="Colors" end={(<ScopeButton id="colors" />) as JSX.Element}>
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
            </Section>
            <Section title="Corners" end={(<ScopeButton id="shape" />) as JSX.Element}>
                <SliderRow title="Roundness" option={theme.roundness} min={0} max={1.4} step={0.05} format={percent} />
                <SwitchRow title="Rounded screen corners" option={corners.enabled} />
                <SliderRow title="Size of the screen corners" option={corners.radius} min={6} max={40} step={1} format={px} visible={corners.enabled.get} />
            </Section>
            <Section title="Font" end={(<ScopeButton id="font" />) as JSX.Element}>
                <FontRow
                    title="Shell font"
                    option={theme.font}
                    usual="Google Sans Flex"
                    weight={{ option: theme.fontWeight, reset: "", usual: USUAL_WEIGHT }}
                    italic={theme.fontItalic}
                />
            </Section>
            <Animations />
            <Section title="In all themes">
                <StylesRow />
                <LinkRow title="What changes with the theme" hint="Choose what stays the same when you pick another theme." icon="tune" onClicked={() => goTo("theme/scopes")} />
                <SliderRow title="Text size" option={theme.fontScale} min={0.8} max={1.3} step={0.05} format={percent} />
                <ChoiceRow
                    title="Speed of animations"
                    option={animations.speed}
                    options={[
                        { id: "off", label: "Off" },
                        { id: "fast", label: "Fast" },
                        { id: "normal", label: "Normal" },
                        { id: "slow", label: "Slow" },
                    ]}
                />
                <SwitchRow title="Use the colors in other apps" hint="This also changes the colors of kitty and your window borders." option={theme.applyToApps} />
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
            </Section>
            <Tools />
            <button class="pill-button wide" halign={Gtk.Align.START} onClicked={() => (resetLook(), tell("You see the default look now. Click Undo to go back"))}>
                <label label="Reset the look" />
            </button>
        </Page>
    )
}
