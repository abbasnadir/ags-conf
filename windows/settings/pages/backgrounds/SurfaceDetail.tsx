// Everything that can be changed about the background of one part.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { openPopup } from "../../../../shared/services/popups"
import { BARS } from "../../../../shared/settings/bar"
import { settings } from "../../../../shared/settings/options"
import { isChanged, resetSurface, surfaceInfo, surfaceOptions } from "../../../../shared/settings/surfaces"
import { Surface } from "../../../../shared/settings/types"
import { goBack } from "../../nav"
import { ColorRow } from "../../rows/ColorRow"
import { ImageRow } from "../../rows/ImageRow"
import { ChoiceRow, percent, SliderRow, SwitchRow } from "../../rows/controls"
import { Block, Page, Section } from "../../rows/layout"

const px = (v: number) => `${v} px`

export function SurfaceDetail({ id }: { id: Surface }) {
    const { label, icon, window, widgets } = surfaceInfo(id)
    const options = surfaceOptions(id)
    const isWindow = window || id === "all"
    const isPopup = id === "all" || Object.keys(widgets)[0].endsWith(".popup-surface")
    const barStyle = id === "top" || id === "bottom" ? BARS[id].style : null
    const pill = (text: string, onClicked: () => void, visible: boolean | ReturnType<typeof createComputed<boolean>> = true) => (
        <button class="pill-button" valign={Gtk.Align.CENTER} visible={visible} onClicked={onClicked}>
            <label label={text} />
        </button>
    )
    return (
        <Page
            title={label}
            icon={icon}
            hint={id === "all" ? "Changing something here changes it for every window" : undefined}
            onBack={goBack}
            end={
                (
                    <box spacing={6}>
                        {pill("Show it", () => openPopup(id), isPopup && id !== "all" && id !== "settings")}
                        {pill("Reset", () => resetSurface(id), createComputed(() => id === "all" || isChanged(id)))}
                    </box>
                ) as JSX.Element
            }
        >
            {!!barStyle && (
                <Section visible={barStyle.get((s) => s === "islands")}>
                    <Block title="This bar has no background" hint="With the Islands shape only its items have one. Change those under “Items in the bars”." />
                </Section>
            )}
            <Section title="Background">
                <ColorRow title="Color" option={options.color} />
                <ColorRow title="Second color" hint="Makes it a gradient" option={options.color2} />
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
                {id === "ai" && <SwitchRow title="Blur what's behind it" hint="Shows below 100% opacity" option={settings.ai.look.blur} />}
                <ImageRow title="Picture" options={options} />
            </Section>
            <Section title="Shape and text">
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
                <ColorRow title="Color of the border" option={options.borderColor} visible={options.border.get((b) => b > 0)} />
                <ColorRow title="Color of the text" option={options.text} />
                {isPopup && <SliderRow title="Space inside" option={options.padding} min={4} max={40} step={1} format={px} />}
                {isWindow && <SwitchRow title="Shadow" option={options.shadow} />}
            </Section>
        </Page>
    )
}
