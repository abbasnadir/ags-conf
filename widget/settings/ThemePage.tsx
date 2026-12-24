import { Gtk } from "ags/gtk4"
import { createComputed, createState } from "gnim"
import { THEME_WALLPAPERS, ThemeValues, settings } from "../../lib/settings"
import { ColorOverrides, ColorRole, Hsl, hexToHsl, hslToHex, parseHex } from "../../lib/color"
import { Icon } from "../../lib/icons"
import { closePopup, openPopup } from "../../lib/popup"
import { runTool } from "../../lib/tools"
import { debounce, exists, timeout } from "../../lib/util"
import {
    applyTheme,
    currentTheme,
    generating,
    palette,
    regenerate,
    setMode,
    setOverrides,
    setSeed,
} from "../../services/theme"
import { setWallpaper, thumbnail } from "../../services/wallpaper"
import { Segmented } from "../sidebar/common"
import { SCHEMES } from "../wallpaper/WallpaperPicker"
import { Block, Disclosure, Flow, Page, Row, SWATCHES, Section, SliderRow, SwitchRow, TextRow, percent } from "./common"

const { theme } = settings

// ---------------------------------------------------------------- ready-made themes

interface Theme {
    name: string
    values: Partial<ThemeValues>
    /** file in THEME_WALLPAPERS */
    wallpaper?: string
}

function ready(name: string, mode: "dark" | "light", wallpaper: string, overrides: Required<ColorOverrides>): Theme {
    return { name, wallpaper, values: { mode, source: "color", seed: overrides.primary, overrides } }
}

const THEMES: Theme[] = [
    { name: "From wallpaper", values: { source: "wallpaper", overrides: {} } },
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

function ThemeCard({ name, values, wallpaper, onDelete }: Theme & { onDelete?: () => void }) {
    const c = values.overrides ?? {}
    const active = createComputed(
        () =>
            theme.source() === values.source &&
            (values.source !== "color" || theme.seed() === values.seed) &&
            JSON.stringify(theme.overrides()) === JSON.stringify(values.overrides ?? {}),
    )
    const file = wallpaper && `${THEME_WALLPAPERS}/${wallpaper}.jpg`
    const apply = () => {
        if (file && theme.withWallpaper.peek()) setWallpaper(file)
        applyTheme(values)
    }
    const image = (path: string) => (path && exists(path) ? `background-image: url("file://${thumbnail(path)}");` : "")
    const picture = file ? image(file) : values.source === "wallpaper" ? settings.wallpaper.current.get(image) : ""
    const colors = [c.surface, c.primary, c.secondary, c.tertiary].filter(Boolean)
    return (
        <button class={active((a) => `theme-card ${a ? "active" : ""}`)} onClicked={apply}>
            <overlay>
                <box orientation={Gtk.Orientation.VERTICAL}>
                    <box
                        class="theme-picture"
                        css={picture || `background-color: ${c.surface ?? values.seed ?? "#444444"};`}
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

function Themes() {
    let entry: Gtk.Entry
    const save = () => {
        const name = entry.text.trim()
        if (!name) return entry.grab_focus()
        theme.saved.set([...theme.saved.peek().filter((t) => t.name !== name), { name, values: currentTheme() }])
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
            <SwitchRow title="Change the wallpaper too" hint="Each theme comes with a matching one" option={theme.withWallpaper} />
            <Block title="Your themes" visible={theme.saved.get((s) => s.length > 0)}>
                <Flow items={theme.saved.get((s) => s.map((t) => JSON.stringify(t)))} minPerLine={4} perLine={4} spacing={10}>
                    {(item) => {
                        const t: Theme = JSON.parse(item)
                        const remove = () => theme.saved.set(theme.saved.peek().filter((x) => x.name !== t.name))
                        return <ThemeCard name={t.name} values={t.values} onDelete={remove} />
                    }}
                </Flow>
            </Block>
            <Row title="Save the current look">
                <entry widthChars={20} valign={Gtk.Align.CENTER} placeholderText="Name" $={(self) => (entry = self)} onActivate={save} />
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={save}>
                    <label label="Save" />
                </button>
            </Row>
        </Section>
    )
}

// ---------------------------------------------------------------- color editor

type Target = "seed" | ColorRole

const TARGETS: { id: Target; label: string }[] = [
    { id: "seed", label: "Base" },
    { id: "primary", label: "Accent" },
    { id: "secondary", label: "Selected" },
    { id: "tertiary", label: "Second accent" },
    { id: "surface", label: "Background" },
    { id: "on_surface", label: "Text" },
]

function ColorEditor() {
    const [target, setTarget] = createState<Target>("primary")
    const color = createComputed(() => {
        const t = target()
        return t === "seed" ? theme.seed() : (theme.overrides()[t] ?? palette()[t] ?? "#888888")
    })
    const [hsl, setHsl] = createState<Hsl>(hexToHsl(color.peek()))
    // Keep hue and saturation while dragging through grey or black, where the hex loses them.
    color.subscribe(() => {
        if (hslToHex(hsl.peek()) !== color.peek()) setHsl(hexToHsl(color.peek()))
    })

    const commit = (hex: string) => {
        const t = target.peek()
        if (t === "seed") setSeed(hex)
        else setOverrides({ ...theme.overrides.peek(), [t]: hex })
    }
    const queueCommit = debounce(25, commit)
    const change = (part: Partial<Hsl>) => {
        setHsl({ ...hsl.peek(), ...part })
        queueCommit(hslToHex(hsl.peek()))
    }
    const pick = () => {
        const t = target.peek()
        closePopup("settings")
        timeout(350, () => {
            runTool("picker")
                .then((out) => {
                    const hex = parseHex(out.trim().split("\n").pop() ?? "")
                    if (hex && target.peek() === t) commit(hex)
                })
                .finally(() => openPopup("settings", "theme"))
        })
    }
    const customized = createComputed(() => {
        const t = target()
        return t === "seed" ? theme.source() === "color" : t in theme.overrides()
    })
    const reset = () => {
        const t = target.peek()
        if (t === "seed") {
            theme.source.set("wallpaper")
            return regenerate()
        }
        const next = { ...theme.overrides.peek() }
        delete next[t]
        setOverrides(next)
    }

    const slider = (label: string, cls: string, max: number, get: (c: Hsl) => number, set: (v: number) => Partial<Hsl>) => (
        <box spacing={12}>
            <label class="hint" label={label} widthChars={10} xalign={0} />
            <slider
                class={`color-slider ${cls}`}
                hexpand
                min={0}
                max={max}
                value={hsl(get)}
                onChangeValue={(_s, _scroll, v) => change(set(Math.min(max, Math.max(0, v))))}
            />
        </box>
    )

    return (
        <Disclosure title="Pick single colors" hint="Accent, background, text and more">
            <Segmented options={TARGETS} value={target} onSelect={setTarget} />
            <label
                class="hint"
                xalign={0}
                wrap
                label={target((t) =>
                    t === "seed"
                        ? "The whole palette is generated from this color instead of the wallpaper."
                        : "Only changes this color. The rest still comes from the wallpaper or base color.",
                )}
            />
            <box spacing={12}>
                <box class="color-preview" css={color((c) => `background-color: ${c};`)} valign={Gtk.Align.CENTER} />
                <entry
                    widthChars={9}
                    text={color}
                    tooltipText="Hex color, Enter to apply"
                    onActivate={(self) => {
                        const hex = parseHex(self.text)
                        if (hex) commit(hex)
                        else self.text = color.peek()
                    }}
                />
                <button class="icon-button" tooltipText="Pick from the screen" onClicked={pick}>
                    <Icon name="colorize" size={20} />
                </button>
                <box hexpand />
                <button class="pill-button" valign={Gtk.Align.CENTER} sensitive={customized} onClicked={reset}>
                    <label label="Reset" />
                </button>
            </box>
            {slider("Hue", "hue", 360, (c) => c.h, (h) => ({ h }))}
            {slider("Saturation", "plain", 1, (c) => c.s, (s) => ({ s }))}
            {slider("Lightness", "lightness", 1, (c) => c.l, (l) => ({ l }))}
            <box spacing={6} homogeneous>
                {SWATCHES.map((s) => (
                    <button class="color-swatch" css={`background-color: ${s};`} tooltipText={s} onClicked={() => commit(s)} />
                ))}
            </box>
        </Disclosure>
    )
}

// ---------------------------------------------------------------- page

export default function ThemePage() {
    return (
        <Page title="Theme" hint="Colors, shapes and text of the whole shell">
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
                            onSelect={setMode}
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
                <SliderRow title="Panel opacity" option={theme.panelOpacity} min={0.5} max={1} step={0.01} format={percent} />
                <SliderRow title="Text size" option={theme.fontScale} min={0.8} max={1.3} step={0.05} format={percent} />
                <TextRow title="Font" hint="Name of an installed font" option={theme.font} placeholder="Google Sans Flex" width={24} />
            </Section>
            <button
                class="pill-button wide"
                halign={Gtk.Align.START}
                onClicked={() =>
                    applyTheme({
                        mode: "dark",
                        scheme: "scheme-tonal-spot",
                        source: "wallpaper",
                        overrides: {},
                        roundness: 1,
                        barOpacity: 0.4,
                        panelOpacity: 0.97,
                        font: "",
                        fontScale: 1,
                    })
                }
            >
                <label label="Reset theme" />
            </button>
        </Page>
    )
}
