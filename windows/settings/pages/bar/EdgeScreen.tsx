// Screen of one bar: its shape, sizes and background.
import { Gtk } from "ags/gtk4"
import { applyLook } from "../../../../shared/services/look/saved-themes"
import { BARS, Edge, edgeValues } from "../../../../shared/settings/bar"
import { settings } from "../../../../shared/settings/options"
import { surfaceInfo } from "../../../../shared/settings/surfaces"
import { tell } from "../../feedback"
import { goBack } from "../../nav"
import { SurfaceButtons, SurfaceRows } from "../../rows/SurfaceRows"
import { UndoButton } from "../../rows/UndoButton"
import { ChoiceRow, px, SliderRow } from "../../rows/controls"
import { Disclosure, Page, Row, Section } from "../../rows/layout"
import { edgeName } from "./items"

/** Gives the other bar the same shape, sizes and background. */
function copy(from: Edge, to: Edge) {
    const { perEdge } = settings.bar
    const { surfaces } = settings.theme
    applyLook(`copying the ${edgeName(from).toLowerCase()}`, {
        "bar.perEdge": { ...perEdge.peek(), [to]: edgeValues(from) },
        "theme.pictures": { ...surfaces.peek(), [to]: { ...surfaces.peek()[from] } },
    })
}

export function EdgeScreen({ edge }: { edge: Edge }) {
    const options = BARS[edge]
    const other = edge === "top" ? "bottom" : "top"
    return (
        <Page
            title={edgeName(edge)}
            icon={surfaceInfo(edge).icon}
            onBack={goBack}
            end={
                (
                    <box spacing={6}>
                        <UndoButton />
                        <SurfaceButtons ids={[edge]} />
                    </box>
                ) as JSX.Element
            }
        >
            <Section title="Shape and size">
                <ChoiceRow
                    title="Shape"
                    option={options.style}
                    options={[
                        { id: "full", label: "Full width" },
                        { id: "floating", label: "Floating" },
                        { id: "islands", label: "Islands" },
                    ]}
                />
                <SliderRow title="Height" option={options.height} min={34} max={72} step={1} format={px} />
                <SliderRow
                    title="Distance to the screen edges"
                    option={options.gap}
                    min={0}
                    max={30}
                    step={1}
                    format={px}
                    visible={options.style.get((s) => s === "floating")}
                />
                <Disclosure title="Spacing">
                    <SliderRow title="Above and below the items" option={options.padding} min={0} max={14} step={1} format={px} />
                    <SliderRow title="At both ends" option={options.sidePadding} min={0} max={60} step={1} format={px} />
                    <SliderRow title="Between items" option={options.spacing} min={0} max={30} step={1} format={px} />
                </Disclosure>
            </Section>
            <SurfaceRows id={edge} />
            <Section>
                <Row title={`Make the ${edgeName(other).toLowerCase()} look the same`} hint="Shape, sizes and background">
                    <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => (copy(edge, other), tell(`The ${edgeName(other).toLowerCase()} looks the same now`))}>
                        <label label="Copy" />
                    </button>
                </Row>
            </Section>
        </Page>
    )
}
