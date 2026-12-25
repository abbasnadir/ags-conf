// Ready-made and saved themes.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { ColorOverrides } from "../../../../shared/lib/color"
import { pictureStyle, thumbnail } from "../../../../shared/lib/image"
import { applyLook, currentLook, isCurrentLook, savedLook } from "../../../../shared/services/look/saved-themes"
import { settings, THEME_WALLPAPERS } from "../../../../shared/settings/options"
import { Look } from "../../../../shared/settings/types"
import { Flow } from "../../../../shared/ui/Flow"
import { Icon } from "../../../../shared/ui/Icon"
import { SwitchRow } from "../../rows/controls"
import { Block, Row, Section } from "../../rows/layout"

export const { theme } = settings

// ---------------------------------------------------------------- ready-made themes

interface Theme {
    name: string
    look: Look
}

const COLORS = "theme.overrides"
const WALLPAPER = "wallpaper.current"

function ready(name: string, mode: "dark" | "light", wallpaper: string, overrides: Required<ColorOverrides>): Theme {
    return {
        name,
        look: {
            "theme.mode": mode,
            "theme.source": "color",
            "theme.seed": overrides.primary,
            [COLORS]: overrides,
            [WALLPAPER]: `${THEME_WALLPAPERS}/${wallpaper}.jpg`,
        },
    }
}

const THEMES: Theme[] = [
    { name: "From wallpaper", look: { "theme.source": "wallpaper", [COLORS]: {} } },
    ready("Midnight", "dark", "midnight", { primary: "#8fb0ff", secondary: "#8b93c9", tertiary: "#c3a6f5", surface: "#0f1220", on_surface: "#e3e6f5" }),
    ready("Catppuccin", "dark", "catppuccin", { primary: "#cba6f7", secondary: "#89b4fa", tertiary: "#f5c2e7", surface: "#1e1e2e", on_surface: "#cdd6f4" }),
    ready("Tokyo Night", "dark", "tokyo-night", { primary: "#7aa2f7", secondary: "#bb9af7", tertiary: "#ff9e9e", surface: "#1a1b26", on_surface: "#c0caf5" }),
    ready("Nord", "dark", "nord", { primary: "#88c0d0", secondary: "#81a1c1", tertiary: "#b48ead", surface: "#2e3440", on_surface: "#eceff4" }),
    ready("Gruvbox", "dark", "gruvbox", { primary: "#fabd2f", secondary: "#d79921", tertiary: "#fe8019", surface: "#282828", on_surface: "#ebdbb2" }),
    ready("Everforest", "dark", "everforest", { primary: "#a7c080", secondary: "#83c092", tertiary: "#dbbc7f", surface: "#2d353b", on_surface: "#d3c6aa" }),
    ready("Rosé Pine", "dark", "rose-pine", { primary: "#ebbcba", secondary: "#c4a7e7", tertiary: "#f6c177", surface: "#191724", on_surface: "#e0def4" }),
    ready("Kanagawa", "dark", "kanagawa", { primary: "#7e9cd8", secondary: "#957fb8", tertiary: "#ffa066", surface: "#1f1f28", on_surface: "#dcd7ba" }),
    ready("Pure black", "dark", "oled", { primary: "#8ab4f8", secondary: "#7d8fb3", tertiary: "#9ad0c2", surface: "#000000", on_surface: "#ececf1" }),
    ready("Latte", "light", "latte", { primary: "#7a3fe0", secondary: "#9a6bea", tertiary: "#c2479f", surface: "#eff1f5", on_surface: "#3e4159" }),
    ready("Rosé Dawn", "light", "rose-dawn", { primary: "#a8485f", secondary: "#cf7d8b", tertiary: "#b8651b", surface: "#faf4ed", on_surface: "#4a4467" }),
]

function ThemeCard({ name, look, onDelete }: Theme & { onDelete?: () => void }) {
    const c = (look[COLORS] ?? {}) as ColorOverrides
    const active = createComputed(() => isCurrentLook(look))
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
    }
    return (
        <Section title="Themes">
            <Block>
                <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} minChildrenPerLine={4} maxChildrenPerLine={4} homogeneous columnSpacing={10} rowSpacing={10}>
                    {THEMES.map((t) => (
                        <ThemeCard {...t} />
                    ))}
                </Gtk.FlowBox>
            </Block>
            <SwitchRow title="Change the wallpaper too" hint="Each ready-made theme comes with one. Your own always bring theirs back." option={theme.withWallpaper} />
            <Block title="Your themes" visible={theme.saved.get((s) => s.length > 0)}>
                <Flow items={theme.saved.get((s) => s.map((t) => JSON.stringify(t)))} minPerLine={4} perLine={4} spacing={10}>
                    {(item) => {
                        const t = JSON.parse(item)
                        const remove = () => theme.saved.set(theme.saved.peek().filter((x) => x.name !== t.name))
                        return <ThemeCard name={t.name} look={savedLook(t)} onDelete={remove} />
                    }}
                </Flow>
            </Block>
            <Row title="Save the current look" hint="Colors, wallpaper, bars, pictures, battery and custom CSS">
                <entry widthChars={20} valign={Gtk.Align.CENTER} placeholderText="Name" $={(self) => (entry = self)} onActivate={save} />
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={save}>
                    <label label="Save" />
                </button>
            </Row>
        </Section>
    )
}
