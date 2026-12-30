// Ready-made and saved themes.
import { Gtk } from "ags/gtk4"
import { createComputed, With } from "gnim"
import { ColorOverrides } from "../../../../shared/lib/color"
import { pictureStyle, thumbnail } from "../../../../shared/lib/image"
import { READY_THEMES, readyTheme, ThemeVersion } from "../../../../shared/services/look/ready-themes"
import { applyLook, currentLook, isCurrentLook, savedLook } from "../../../../shared/services/look/saved-themes"
import { settings } from "../../../../shared/settings/options"
import { Look } from "../../../../shared/settings/types"
import { Flow } from "../../../../shared/ui/Flow"
import { Icon } from "../../../../shared/ui/Icon"
import { tell } from "../../feedback"
import { SwitchRow } from "../../rows/controls"
import { Block, Row, Section } from "../../rows/layout"

export const { theme } = settings

// ---------------------------------------------------------------- ready-made themes

interface Theme {
    name: string
    look: Look
    /** Whether it is in use, when that is more than having the same values */
    isActive?: () => boolean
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

function ThemeCard({ name, look, isActive = () => isCurrentLook(look), onDelete }: Theme & { onDelete?: () => void }) {
    const c = (look[COLORS] ?? {}) as ColorOverrides
    const active = createComputed(isActive)
    const apply = () => {
        const { [WALLPAPER]: wallpaper, ...rest } = look
        applyLook(name, (onDelete || theme.withWallpaper.peek()) && wallpaper ? look : rest)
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
                {onDelete && (
                    <button
                        $type="overlay"
                        class="theme-delete"
                        tooltipText={`Delete ${name}`}
                        halign={Gtk.Align.END}
                        valign={Gtk.Align.START}
                        onClicked={onDelete}
                    >
                        <Icon name="close" size={14} />
                    </button>
                )}
            </overlay>
        </button>
    )
}

export function Themes() {
    let entry: Gtk.Entry
    const save = () => {
        const name = entry.text.trim()
        if (!name) return entry.grab_focus()
        theme.saved.set([...theme.saved.peek().filter((t) => t.name !== name), { name, look: currentLook() }])
        entry.text = ""
        tell(`“${name}” saved in your themes`)
    }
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
            <SwitchRow title="Change the wallpaper too" hint="Themes that you saved always bring back their wallpaper." option={theme.withWallpaper} />
            <Block title="Your themes" visible={theme.saved.get((s) => s.length > 0)}>
                <Flow items={theme.saved.get((s) => s.map((t) => JSON.stringify(t)))} minPerLine={4} perLine={4} spacing={10}>
                    {(item) => {
                        const t = JSON.parse(item)
                        const remove = () => {
                            theme.saved.set(theme.saved.peek().filter((x) => x.name !== t.name))
                            tell(`“${t.name}” deleted`)
                        }
                        return <ThemeCard name={t.name} look={savedLook(t)} onDelete={remove} />
                    }}
                </Flow>
            </Block>
            <Row title="Save the current look" hint="This saves your colors, wallpaper, bars, battery, lock screen and shared styles.">
                <entry widthChars={20} valign={Gtk.Align.CENTER} placeholderText="Name" $={(self) => (entry = self)} onActivate={save} />
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={save}>
                    <label label="Save" />
                </button>
            </Row>
        </Section>
    )
}
