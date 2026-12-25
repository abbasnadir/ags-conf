// Look of the bars.
import { Gtk } from "ags/gtk4"
import { createState, createComputed } from "gnim"
import { BARS, bothEdges, Edge, hasBar } from "../../../../shared/settings/bar"
import { settings } from "../../../../shared/settings/options"
import { Segmented } from "../../../../shared/ui/Segmented"
import { ChoiceRow, percent, SliderRow, SwitchRow } from "../../rows/controls"
import { Disclosure, Section } from "../../rows/layout"

type Scope = "both" | Edge
const [scope, setScope] = createState<Scope>("both")

const px = (v: number) => `${v} px`

function StyleRows({ of, visible }: { of: Scope; visible: ReturnType<typeof hasBar> }) {
    const options = of === "both" ? bothEdges : BARS[of]
    const { perEdge } = settings.bar
    const changed = perEdge.get((e) => of !== "both" && Object.values(e[of] ?? {}).some((v) => v !== undefined))
    return (
        <box orientation={Gtk.Orientation.VERTICAL} visible={visible}>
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
                title="Opacity"
                option={options.opacity}
                min={0}
                max={1}
                step={0.05}
                format={percent}
                visible={options.style.get((s) => s !== "islands")}
            />
            <Disclosure title="Spacing" hint="Padding, gaps between items, distance to the screen edges">
                <SliderRow title="Above and below the items" option={options.padding} min={0} max={14} step={1} format={px} />
                <SliderRow title="At both ends" option={options.sidePadding} min={0} max={60} step={1} format={px} />
                <SliderRow title="Between items" option={options.spacing} min={0} max={30} step={1} format={px} />
                <SliderRow
                    title="To the screen edges"
                    option={options.gap}
                    min={0}
                    max={30}
                    step={1}
                    format={px}
                    visible={options.style.get((s) => s === "floating")}
                />
            </Disclosure>
            <box class="settings-row" visible={changed}>
                <button class="pill-button" onClicked={() => perEdge.set({ ...perEdge.peek(), [of]: {} })}>
                    <label label="Same as the other bar" />
                </button>
            </box>
        </box>
    )
}

export function BarStyle() {
    // Separate styles only make sense while both bars are in use.
    const two = createComputed(() => hasBar("top")() && hasBar("bottom")())
    const shown = createComputed<Scope>(() => (two() ? scope() : "both"))
    return (
        <Section title="Style">
            <box class="settings-row" visible={two}>
                <box hexpand orientation={Gtk.Orientation.VERTICAL}>
                    <Segmented
                        options={[
                            { id: "both", label: "Both bars" },
                            { id: "top", label: "Only top" },
                            { id: "bottom", label: "Only bottom" },
                        ]}
                        value={scope}
                        onSelect={setScope}
                    />
                </box>
            </box>
            <StyleRows of="both" visible={shown((s) => s === "both")} />
            <StyleRows of="top" visible={shown((s) => s === "top")} />
            <StyleRows of="bottom" visible={shown((s) => s === "bottom")} />
            <SwitchRow title="Rounded screen corners" option={settings.corners.enabled} />
        </Section>
    )
}
