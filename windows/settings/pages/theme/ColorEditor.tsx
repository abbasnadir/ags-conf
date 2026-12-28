// Changes single colors of the palette.
import { Gtk } from "ags/gtk4"
import { createState, createComputed } from "gnim"
import { ColorRole } from "../../../../shared/lib/color"
import { palette } from "../../../../shared/services/look/palette"
import { regenerate, setColor, setSeed, shownOverrides } from "../../../../shared/services/look/theme"
import { Segmented } from "../../../../shared/ui/Segmented"
import { ColorPicker } from "../../rows/ColorPicker"
import { Disclosure } from "../../rows/layout"
import { theme } from "./Themes"

const HINTS: Partial<Record<Target, string>> = {
    seed: "The whole palette is generated from this color instead of the wallpaper.",
    container: "Behind the time and other items in the bar, cards, buttons and answers in the chat.",
    highlight: "Behind items of the bar while they are open, and your own messages in the chat.",
}

type Target = "seed" | ColorRole

/** In rows, because one row would make the window wider. */
const TARGETS: { id: Target; label: string }[][] = [
    [
        { id: "seed", label: "Base" },
        { id: "primary", label: "Accent" },
        { id: "tertiary", label: "Second accent" },
        { id: "secondary", label: "Selected" },
    ],
    [
        { id: "surface", label: "Background" },
        { id: "container", label: "Boxes" },
        { id: "highlight", label: "Highlight" },
        { id: "on_surface", label: "Text" },
    ],
]

/** Names in the palette, where they differ */
const SHOWN_AS: Partial<Record<Target, string>> = { container: "surface_container", highlight: "primary_container" }

export function ColorEditor() {
    const [target, setTarget] = createState<Target>("primary")
    const color = createComputed(() => {
        const t = target()
        return t === "seed" ? theme.seed() : (shownOverrides()[t] ?? palette()[SHOWN_AS[t] ?? t] ?? "#888888")
    })
    const commit = (hex: string) => {
        const t = target.peek()
        if (t === "seed") setSeed(hex)
        else setColor(t, hex)
    }
    const customized = createComputed(() => {
        const t = target()
        return t === "seed" ? theme.source() === "color" : t in shownOverrides()
    })
    const reset = () => {
        const t = target.peek()
        if (t === "seed") {
            theme.source.set("wallpaper")
            return regenerate()
        }
        setColor(t, null)
    }

    return (
        <Disclosure title="Pick single colors" hint="Accent, background, text and more">
            {TARGETS.map((row) => (
                <Segmented options={row} value={target} onSelect={setTarget} />
            ))}
            <label
                class="hint"
                xalign={0}
                wrap
                label={target((t) => HINTS[t] ?? "Only changes this color. The rest still comes from the wallpaper or base color.")}
            />
            <ColorPicker color={color} onPick={commit}>
                <button class="pill-button" valign={Gtk.Align.CENTER} sensitive={customized} onClicked={reset}>
                    <label label="Reset" />
                </button>
            </ColorPicker>
        </Disclosure>
    )
}
