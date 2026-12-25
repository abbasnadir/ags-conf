import { Gtk } from "ags/gtk4"
import { createState, For, createComputed, With } from "gnim"
import { batteryPresent } from "../../shared/services/devices/battery"
import { BARS, bothEdges, Edge, hasBar, MODULE_INFO, MODULES, slotModules } from "../../shared/settings/bar"
import { BAR_LAYOUTS, BAR_SLOTS, BarLayout, BarModule, BarSlot } from "../../shared/settings/bar-layouts"
import { settings } from "../../shared/settings/options"
import { Flow } from "../../shared/ui/Flow"
import { Icon } from "../../shared/ui/Icon"
import { Segmented } from "../../shared/ui/Segmented"
import ItemOptions from "./ItemOptions"
import { Block, ChoiceRow, Disclosure, Page, percent, Section, SliderRow, SwitchRow } from "./common"

const { modules } = settings.bar
const [selected, setSelected] = createState<BarModule | null>(null)

/** Leaves the detail screen; false when there was none. */
export function closeItem() {
    const open = selected.peek() !== null
    setSelected(null)
    return open
}

function slotOf(layout: BarLayout, id: BarModule): BarSlot | undefined {
    return BAR_SLOTS.find((s) => slotModules(layout, s).includes(id))
}

/** Move a module to a slot (undefined = hidden), at `index` or the end. */
function place(id: BarModule, slot?: BarSlot, index?: number) {
    const next: BarLayout = {}
    for (const s of BAR_SLOTS) next[s] = slotModules(modules.peek(), s).filter((m) => m !== id)
    if (slot) next[slot]!.splice(index ?? next[slot]!.length, 0, id)
    modules.set(next)
}

function shift(id: BarModule, delta: number) {
    const slot = slotOf(modules.peek(), id)
    if (!slot) return
    const list = slotModules(modules.peek(), slot)
    const to = list.indexOf(id) + delta
    if (to >= 0 && to < list.length) place(id, slot, to)
}

const SLOT_LABELS = ["Left", "Center", "Right"]
const EDGES: Edge[] = ["top", "bottom"]
const slotAt = (edge: Edge, i: number) => `${edge}-${SLOT_LABELS[i].toLowerCase()}` as BarSlot
const edgeName = (edge: Edge) => (edge === "top" ? "Top bar" : "Bottom bar")

function Chip({ id }: { id: BarModule }) {
    return (
        <button class="layout-chip" tooltipText="Move or customize" onClicked={() => setSelected(id)}>
            <box spacing={6}>
                <Icon name={MODULE_INFO[id].icon} size={16} />
                <label label={MODULE_INFO[id].label} />
            </box>
        </button>
    )
}

function BarMap({ edge }: { edge: Edge }) {
    return (
        <Block title={edgeName(edge)}>
            <box spacing={8} homogeneous>
                {SLOT_LABELS.map((label, i) => {
                    const list = modules.get((l) => slotModules(l, slotAt(edge, i)))
                    return (
                        <box class="layout-slot" orientation={Gtk.Orientation.VERTICAL} spacing={4} hexpand>
                            <label class="hint" label={label} halign={Gtk.Align.START} />
                            <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                                <For each={list}>{(id) => <Chip id={id} />}</For>
                            </box>
                        </box>
                    )
                })}
            </box>
        </Block>
    )
}

/** Where one item sits: a small map of both bars to click on. */
function Position({ id }: { id: BarModule }) {
    const slot = modules.get((l) => slotOf(l, id))
    const cell = (target: BarSlot | undefined, label: string) => (
        <button
            class={slot((s) => `slot-choice ${s === target ? "active" : ""}`)}
            onClicked={() => slot.peek() !== target && place(id, target)}
        >
            <label label={label} />
        </button>
    )
    const placed = slot((s) => s !== undefined)
    return (
        <Section title="Position">
            {EDGES.map((edge) => (
                <box class="settings-row" spacing={16}>
                    <label class="settings-title" label={edgeName(edge)} widthChars={11} xalign={0} />
                    <box spacing={6} homogeneous hexpand>
                        {SLOT_LABELS.map((label, i) => cell(slotAt(edge, i), label))}
                    </box>
                </box>
            ))}
            <box class="settings-row" spacing={6}>
                <label class="settings-title" label="Order" hexpand halign={Gtk.Align.START} />
                <button class="pill-button" sensitive={placed} onClicked={() => shift(id, -1)}>
                    <label label="Earlier" />
                </button>
                <button class="pill-button" sensitive={placed} onClicked={() => shift(id, 1)}>
                    <label label="Later" />
                </button>
                <button class="pill-button" sensitive={placed} onClicked={() => place(id)}>
                    <label label="Hide" />
                </button>
            </box>
        </Section>
    )
}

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

function BarStyle() {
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

function Battery() {
    const { battery, batteryStrip } = settings
    return (
        <Section title="Battery" hint="The color changes below 50% and below 20%" visible={batteryPresent}>
            <ChoiceRow
                title="Colors"
                option={battery.colors}
                options={[
                    { id: "health", label: "Green, yellow, red" },
                    { id: "theme", label: "Theme" },
                ]}
            />
            <SwitchRow title="Also at 100%" hint="Otherwise nothing is colored when the battery is full" option={battery.colorFull} />
            <SwitchRow title="Line under the icon" option={battery.underline} />
            <SwitchRow
                title="Fill the bar up to the charge level"
                hint="Full width and floating bars only"
                option={batteryStrip.enabled}
            />
        </Section>
    )
}

function Detail({ id }: { id: BarModule }) {
    return (
        <Page title={MODULE_INFO[id].label} icon={MODULE_INFO[id].icon} onBack={closeItem}>
            <Position id={id} />
            <ItemOptions id={id} />
        </Page>
    )
}

export default function BarPage() {
    const hidden = modules.get((l) => MODULES.filter((m) => !slotOf(l, m)))
    return (
        <box>
            <Page title="Bar" hint="Click an item to move or customize it" visible={selected((s) => s === null)}>
                <Section title="Items">
                    <Block>
                        <box spacing={8} homogeneous>
                            {BAR_LAYOUTS.map((l) => (
                                <button
                                    class={modules.get(
                                        (cur) =>
                                            `preset-card ${BAR_SLOTS.every((s) => slotModules(cur, s).join() === slotModules(l.layout, s).join()) ? "active" : ""}`,
                                    )}
                                    onClicked={() => modules.set(l.layout)}
                                >
                                    <box spacing={8} halign={Gtk.Align.CENTER}>
                                        <Icon name={l.icon} size={18} />
                                        <label label={l.label} />
                                    </box>
                                </button>
                            ))}
                        </box>
                    </Block>
                    <BarMap edge="top" />
                    <BarMap edge="bottom" />
                    <Block title="Hidden" visible={hidden((h) => h.length > 0)}>
                        <Flow items={hidden} perLine={5}>
                            {(id) => <Chip id={id as BarModule} />}
                        </Flow>
                    </Block>
                </Section>
                <BarStyle />
                <Battery />
            </Page>
            <box visible={selected((s) => s !== null)} hexpand>
                <With value={selected}>{(id) => id && <Detail id={id} />}</With>
            </box>
        </box>
    )
}
