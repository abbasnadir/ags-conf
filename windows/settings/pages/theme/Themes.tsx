// Ready-made themes and your own.
import { Gtk } from "ags/gtk4"
import { createComputed, createState, With } from "gnim"
import { allowed } from "../../../../shared/lib/allowed"
import { ColorOverrides } from "../../../../shared/lib/color"
import { pictureStyle, thumbnail } from "../../../../shared/lib/image"
import { READY_THEMES, readyTheme, ThemeVersion } from "../../../../shared/services/look/ready-themes"
import { applyLook, folderLook, isCurrentLook, isCurrentTheme } from "../../../../shared/services/look/saved-themes"
import { itemCommands } from "../../../../shared/services/look/theme-files"
import { FolderTheme, folderThemes, isAllowed, refreshThemes } from "../../../../shared/services/look/theme-folders"
import { popupOpen } from "../../../../shared/services/popups"
import { savedCommands } from "../../../../shared/settings/commands"
import { settings } from "../../../../shared/settings/options"
import { Look } from "../../../../shared/settings/types"
import { Flow } from "../../../../shared/ui/Flow"
import { Icon } from "../../../../shared/ui/Icon"
import { SwitchRow } from "../../rows/controls"
import { Block, Row, Section } from "../../rows/layout"
import { addTheme, removeTheme, saveCurrent, shareTheme, useTheme } from "./own-themes"

export const { theme } = settings

// ---------------------------------------------------------------- ready-made themes

interface Theme {
    name: string
    look: Look
    /** Whether it is in use, when that is more than having the same values */
    isActive?: () => boolean
    /** Yours have more than a look, and buttons */
    own?: FolderTheme
}

const COLORS = "theme.overrides"
const WALLPAPER = "wallpaper.current"

const FROM_WALLPAPER: Look = { "theme.source": "wallpaper", "theme.style": "", [COLORS]: {} }

const readyLook = ({ colors, wallpaper }: ThemeVersion, style = ""): Look => ({
    "theme.style": style,
    // Pictures and colors for single parts would hide those of the theme.
    ...(style ? { "theme.pictures": {} } : {}),
    "theme.source": "color",
    "theme.seed": colors.primary,
    [COLORS]: colors,
    [WALLPAPER]: wallpaper,
})

function ThemeCard({ name, look, isActive = () => isCurrentLook(look), own }: Theme) {
    const c = (look[COLORS] ?? {}) as ColorOverrides
    const active = createComputed(isActive)
    const apply = () => {
        if (own) return useTheme(own)
        const { [WALLPAPER]: wallpaper, ...rest } = look
        applyLook(name, theme.withWallpaper.peek() && wallpaper ? look : rest)
    }
    const image = (path: string) => (path ? pictureStyle(thumbnail(path)) : "")
    const picture = look[WALLPAPER]
        ? image(look[WALLPAPER] as string)
        : look["theme.source"] === "wallpaper"
          ? settings.wallpaper.current.get(image)
          : ""
    const colors = [c.surface, c.primary, c.secondary, c.tertiary].filter(Boolean)
    return (
        <button class={active((a) => `theme-card ${a ? "active" : ""}`)} onClicked={apply}>
            <overlay>
                <box orientation={Gtk.Orientation.VERTICAL}>
                    <box
                        class="theme-picture"
                        css={picture || `background-color: ${c.surface ?? look["theme.seed"] ?? "#444444"};`}
                        heightRequest={84}
                    >
                        <box class="theme-dots" spacing={3} valign={Gtk.Align.END} halign={Gtk.Align.START} visible={colors.length > 0}>
                            {colors.map((d) => (
                                <box class="theme-dot" css={`background-color: ${d};`} />
                            ))}
                        </box>
                    </box>
                    <label class="theme-name" label={name} ellipsize={3} />
                </box>
                {own && (
                    <box $type="overlay" halign={Gtk.Align.END} valign={Gtk.Align.START}>
                        <button class="theme-button" tooltipText={`Share ${name}`} onClicked={() => void shareTheme(own)}>
                            <Icon name="share" size={14} />
                        </button>
                        <button class="theme-button" tooltipText={`Delete ${name}`} onClicked={() => void removeTheme(own)}>
                            <Icon name="close" size={14} />
                        </button>
                    </box>
                )}
            </overlay>
        </button>
    )
}

/** With their pictures only after you allowed them */
const ownThemes = createComputed(() => {
    allowed()
    return folderThemes().map((t) => JSON.stringify({ theme: t, useFiles: isAllowed(t) }))
})

export function Themes() {
    let entry: Gtk.Entry
    const save = () => {
        const name = entry.text.trim()
        if (!name) return entry.grab_focus()
        entry.text = ""
        void saveCurrent(name, withCommands.peek())
    }
    const [withCommands, setWithCommands] = createState(false)
    popupOpen("settings").subscribe(() => popupOpen("settings").peek() && refreshThemes())
    return (
        <Section title="Themes" hint="You can use every theme in dark or light. Choose the mode below.">
            <Block>
                <With value={theme.mode.get}>
                    {(mode) => (
                        <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} minChildrenPerLine={4} maxChildrenPerLine={4} homogeneous hexpand columnSpacing={10} rowSpacing={10}>
                            <ThemeCard name="From wallpaper" look={FROM_WALLPAPER} />
                            {READY_THEMES.map((t) => (
                                <ThemeCard
                                    name={t.name}
                                    look={readyLook(t[mode], t.style)}
                                    isActive={() => theme.source() === "color" && theme.style() === (t.style ?? "") && readyTheme(theme.overrides()) === t}
                                />
                            ))}
                        </Gtk.FlowBox>
                    )}
                </With>
            </Block>
            <SwitchRow title="Change the wallpaper too" hint="Your own themes always bring back their wallpaper." option={theme.withWallpaper} />
            <Block title="Your themes" visible={folderThemes((all) => all.length > 0)}>
                <Flow items={ownThemes} minPerLine={4} perLine={4} spacing={10}>
                    {(item) => {
                        const { theme: own, useFiles } = JSON.parse(item) as { theme: FolderTheme; useFiles: boolean }
                        return <ThemeCard name={own.name} look={folderLook(own, useFiles)} isActive={() => isCurrentTheme(own)} own={own} />
                    }}
                </Flow>
            </Block>
            <Row title="Add a theme" hint="The shell asks you before it uses pictures, styles, fonts or commands from somebody else.">
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => void addTheme()}>
                    <label label="Choose a file…" />
                </button>
            </Row>
            <Row title="Save the current look" hint="Your theme gets colors, bars, lock screen, and copies of all pictures, styles and fonts that you use now.">
                <entry widthChars={20} valign={Gtk.Align.CENTER} placeholderText="Name" $={(self) => (entry = self)} onActivate={save} />
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={save}>
                    <label label="Save" />
                </button>
            </Row>
            <Row
                title="Save the commands of bar items too"
                hint="Everybody who gets your theme can read them."
                visible={savedCommands.get(() => Object.keys(itemCommands()).length > 0)}
            >
                <switch valign={Gtk.Align.CENTER} onNotifyActive={(self) => setWithCommands(self.active)} />
            </Row>
        </Section>
    )
}
