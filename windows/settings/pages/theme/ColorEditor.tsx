// Changes single colors of the palette.
import { Gtk } from "ags/gtk4"
import { createState, createComputed } from "gnim"
import { ColorRole, hexToHsl, Hsl, hslToHex, parseHex } from "../../../../shared/lib/color"
import { runTool } from "../../../../shared/lib/tools"
import { debounce, timeout } from "../../../../shared/lib/util"
import { palette } from "../../../../shared/services/look/palette"
import { regenerate, setOverrides, setSeed } from "../../../../shared/services/look/theme"
import { closePopup, openPopup } from "../../../../shared/services/popups"
import { Icon } from "../../../../shared/ui/Icon"
import { Segmented } from "../../../../shared/ui/Segmented"
import { SWATCHES } from "../../rows/ColorRow"
import { Disclosure } from "../../rows/layout"
import { theme } from "./Themes"

type Target = "seed" | ColorRole

const TARGETS: { id: Target; label: string }[] = [
    { id: "seed", label: "Base" },
    { id: "primary", label: "Accent" },
    { id: "secondary", label: "Selected" },
    { id: "tertiary", label: "Second accent" },
    { id: "surface", label: "Background" },
    { id: "on_surface", label: "Text" },
]

export function ColorEditor() {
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
