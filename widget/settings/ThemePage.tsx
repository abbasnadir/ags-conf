import { Gtk } from "ags/gtk4"
import { For, createComputed, createState } from "gnim"
import { execAsync } from "ags/process"
import { ThemeValues, settings } from "../../lib/settings"
import { ColorOverrides, ColorRole, Hsl, hexToHsl, hslToHex, parseHex } from "../../lib/color"
import { Icon } from "../../lib/icons"
import { closePopup, openPopup } from "../../lib/popup"
import { debounce, timeout } from "../../lib/util"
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
import { Segmented } from "../sidebar/common"
import { SCHEMES } from "../wallpaper/WallpaperPicker"
import { Section, SliderRow, percent } from "./common"

const { theme } = settings

// ---------------------------------------------------------------- ready-made themes

function preset(name: string, mode: "dark" | "light", overrides: Required<ColorOverrides>) {
    return { name, values: { mode, source: "color" as const, seed: overrides.primary, overrides } }
}

const PRESETS: { name: string; values: Partial<ThemeValues> }[] = [
    { name: "Wallpaper", values: { source: "wallpaper", overrides: {} } },
    preset("Catppuccin", "dark", { primary: "#cba6f7", secondary: "#89b4fa", tertiary: "#f5c2e7", surface: "#1e1e2e", on_surface: "#cdd6f4" }),
    preset("Tokyo Night", "dark", { primary: "#7aa2f7", secondary: "#bb9af7", tertiary: "#7dcfff", surface: "#1a1b26", on_surface: "#c0caf5" }),
    preset("Nord", "dark", { primary: "#88c0d0", secondary: "#81a1c1", tertiary: "#b48ead", surface: "#2e3440", on_surface: "#eceff4" }),
    preset("Gruvbox", "dark", { primary: "#fabd2f", secondary: "#83a598", tertiary: "#fe8019", surface: "#282828", on_surface: "#ebdbb2" }),
    preset("Rosé Pine", "dark", { primary: "#ebbcba", secondary: "#c4a7e7", tertiary: "#f6c177", surface: "#191724", on_surface: "#e0def4" }),
    preset("Black", "dark", { primary: "#e6e6e6", secondary: "#a8a8a8", tertiary: "#7fb4ff", surface: "#000000", on_surface: "#f2f2f2" }),
    preset("Paper", "light", { primary: "#8a5a2b", secondary: "#6f6353", tertiary: "#4d6b57", surface: "#f7f1e5", on_surface: "#2c261d" }),
]

function ThemeCard({ name, values, onDelete }: { name: string; values: Partial<ThemeValues>; onDelete?: () => void }) {
    const c = values.overrides ?? {}
    const active = createComputed(
        () =>
            theme.source() === values.source &&
            (values.source !== "color" || theme.seed() === values.seed) &&
            JSON.stringify(theme.overrides()) === JSON.stringify(values.overrides ?? {}),
    )
    const dots = [c.surface, c.primary, c.tertiary].filter(Boolean)
    return (
        <box class={active((a) => `theme-card ${a ? "active" : ""}`)}>
            <button hexpand onClicked={() => applyTheme(values)}>
                <box spacing={8}>
                    {dots.length === 0 ? (
                        <Icon name={values.source === "color" ? "palette" : "wallpaper"} size={18} />
                    ) : (
                        <box spacing={2}>
                            {dots.map((d) => (
                                <box class="theme-dot" css={`background-color: ${d};`} valign={Gtk.Align.CENTER} />
                            ))}
                        </box>
                    )}
                    <label label={name} ellipsize={3} />
                </box>
            </button>
            {onDelete && (
                <button class="theme-delete" tooltipText={`Delete ${name}`} onClicked={onDelete}>
                    <Icon name="close" size={14} />
                </button>
            )}
        </box>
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
            <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} minChildrenPerLine={3} maxChildrenPerLine={3} homogeneous columnSpacing={6} rowSpacing={6}>
                {PRESETS.map((p) => (
                    <ThemeCard name={p.name} values={p.values} />
                ))}
            </Gtk.FlowBox>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={6} visible={theme.saved.get((s) => s.length > 0)}>
                <label class="settings-title" label="Your themes" halign={Gtk.Align.START} />
                <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} minChildrenPerLine={3} maxChildrenPerLine={3} homogeneous columnSpacing={6} rowSpacing={6}>
                    <For each={theme.saved.get}>
                        {(t) => (
                            <ThemeCard
                                name={t.name}
                                values={t.values}
                                onDelete={() => theme.saved.set(theme.saved.peek().filter((x) => x.name !== t.name))}
                            />
                        )}
                    </For>
                </Gtk.FlowBox>
            </box>
            <box spacing={6}>
                <entry hexpand placeholderText="Name for the current look" $={(self) => (entry = self)} onActivate={save} />
                <button class="pill-button" onClicked={save}>
                    <label label="Save theme" />
                </button>
            </box>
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

const SWATCHES = [
    "#ef5350", "#ff7043", "#ffb300", "#c0ca33", "#66bb6a", "#26a69a",
    "#29b6f6", "#5c7cfa", "#9575cd", "#ec407a", "#8d6e63", "#90a4ae",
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
            execAsync(["hyprpicker", "-f", "hex"])
                .then((out) => {
                    const hex = parseHex(out.trim().split("\n").pop() ?? "")
                    if (hex && target.peek() === t) commit(hex)
                })
                .catch(() => {}) // cancelled with Escape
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
        <Section title="Colors">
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
        </Section>
    )
}

// ---------------------------------------------------------------- page

export default function ThemePage() {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
            <Themes />
            <ColorEditor />
            <Section title="Palette">
                <Segmented
                    options={[
                        { id: "dark", label: "Dark", icon: "dark_mode" },
                        { id: "light", label: "Light", icon: "light_mode" },
                    ]}
                    value={theme.mode.get}
                    onSelect={setMode}
                />
                <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} maxChildrenPerLine={8} columnSpacing={6} rowSpacing={6}>
                    {SCHEMES.map((s) => (
                        <button
                            class={theme.scheme.get((cur) => `chip ${cur === s.id ? "active" : ""}`)}
                            sensitive={generating((g) => !g)}
                            onClicked={() => {
                                theme.scheme.set(s.id)
                                regenerate()
                            }}
                        >
                            <label label={s.label} />
                        </button>
                    ))}
                </Gtk.FlowBox>
            </Section>
            <Section title="Shape and text">
                <SliderRow title="Roundness" option={theme.roundness} min={0} max={1.4} step={0.05} format={percent} />
                <SliderRow title="Bar opacity" option={theme.barOpacity} min={0} max={1} step={0.05} format={percent} />
                <SliderRow title="Panel opacity" option={theme.panelOpacity} min={0.5} max={1} step={0.01} format={percent} />
                <SliderRow title="Text size" option={theme.fontScale} min={0.8} max={1.3} step={0.05} format={percent} />
                <box spacing={12}>
                    <label class="settings-title" label="Font" hexpand halign={Gtk.Align.START} />
                    <entry
                        widthChars={24}
                        placeholderText="Google Sans Flex"
                        text={theme.font.get}
                        tooltipText="Name of an installed font, Enter to apply"
                        onActivate={(self) => theme.font.set(self.text.trim())}
                    />
                </box>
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
                <label label="Reset theme to default" />
            </button>
        </box>
    )
}
