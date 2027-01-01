// Background, shape and text of one part of the shell. Part of the screen of that part.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { palette } from "../../../shared/services/look/palette"
import { openPopup } from "../../../shared/services/popups"
import { BARS } from "../../../shared/settings/bar"
import { settings } from "../../../shared/settings/options"
import { isChanged, resetSurface, surfaceInfo, surfaceOptions } from "../../../shared/settings/surfaces"
import { Surface } from "../../../shared/settings/types"
import { tell } from "../feedback"
import { ColorRow } from "./ColorRow"
import { ImageRow } from "./ImageRow"
import { ChoiceRow, percent, px, SliderRow, SwitchRow } from "./controls"
import { Block, Section, Visible } from "./layout"
import { ScopeButton } from "./ScopeButton"

const isPopup = (id: Surface) => Object.keys(surfaceInfo(id).widgets)[0]?.endsWith(".popup-surface")

function Pill({ label, visible = true, onClicked }: { label: string; visible?: Visible; onClicked: () => void }) {
    return (
        <button class="pill-button" valign={Gtk.Align.CENTER} visible={visible} onClicked={onClicked}>
            <label label={label} />
        </button>
    )
}

/** For the title of the screen: opens the window, and takes back what was changed in the rows below. */
export function SurfaceButtons({ ids }: { ids: Surface[] }) {
    const [id] = ids
    return (
        <box spacing={6}>
            <Pill label="Show it" visible={isPopup(id) && id !== "settings" && id !== "wallpaper"} onClicked={() => openPopup(id)} />
            <Pill
                label="Reset background"
                visible={createComputed(() => id === "all" || ids.some((s) => isChanged(s)))}
                onClicked={() => (ids.forEach(resetSurface), tell("The background is back to default"))}
            />
        </box>
    )
}

/** `name` is for screens that have more than one. */
export function SurfaceRows({ id, name, folded = false }: { id: Surface; name?: string; folded?: boolean }) {
    const { window, widgets } = surfaceInfo(id)
    const fromTheme = (role: string) => palette((p) => p[role] ?? "")
    const usualColor = fromTheme(Object.values(widgets)[0] ?? "surface_container")
    const options = surfaceOptions(id)
    const isWindow = window || id === "all"
    const barStyle = id === "top" || id === "bottom" ? BARS[id].style : null
    const islands = barStyle?.get((s) => s === "islands") ?? false
    const title = (text: string) => (name ? `${name}: ${text}` : text[0].toUpperCase() + text.slice(1))
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={18}>
            <Section folded={folded} title={title("background")} end={(<ScopeButton id={id === "ai" ? "chat" : "backgrounds"} />) as JSX.Element}>
                <Block
                    title="This bar has no background"
                    hint="With the Islands shape, you can change the background of the items in Bar > All items."
                    visible={islands}
                />
                <ColorRow title="Color" option={options.color} usualColor={usualColor} />
                <ColorRow title="Second color for a gradient" usual="None" option={options.color2} />
                <ChoiceRow
                    title="Direction"
                    option={options.direction}
                    options={[
                        { id: "down", label: "Down" },
                        { id: "right", label: "Right" },
                        { id: "diagonal", label: "Diagonal" },
                    ]}
                    visible={options.color2.get((c) => c !== "")}
                />
                <SliderRow title="Opacity" option={options.opacity} min={isWindow ? 0.3 : 0} max={1} step={0.01} format={percent} />
                {id === "ai" && <SwitchRow title="Blur what's behind it" hint="You only see the blur when the opacity is below 100%." option={settings.ai.look.blur} />}
                <ImageRow title="Picture" id={id} options={options} />
            </Section>
            <Section folded title={title("corners, border and text")}>
                <SliderRow
                    title="Rounded corners"
                    option={options.radius}
                    min={0}
                    max={40}
                    step={1}
                    format={px}
                    visible={barStyle ? barStyle.get((s) => s === "floating") : true}
                />
                <SliderRow title="Border" option={options.border} min={0} max={6} step={1} format={px} />
                <ColorRow title="Color of the border" option={options.borderColor} usualColor={fromTheme("outline_variant")} visible={options.border.get((b) => b > 0)} />
                <ColorRow title="Color of the text" option={options.text} usualColor={fromTheme("on_surface")} />
                {(isPopup(id) || id === "all") && <SliderRow title="Space inside" option={options.padding} min={4} max={40} step={1} format={px} />}
                {isWindow && <SwitchRow title="Shadow" option={options.shadow} />}
            </Section>
        </box>
    )
}
