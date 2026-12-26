// Customize > Bar. Its screens: each bar, each item, all items together and the battery.
import { Gtk } from "ags/gtk4"
import { batteryPresent } from "../../../../shared/services/devices/battery"
import { Edge, hasBar, MODULE_INFO, MODULES, slotModules } from "../../../../shared/settings/bar"
import { BAR_LAYOUTS, BAR_SLOTS, BarModule } from "../../../../shared/settings/bar-layouts"
import { Icon } from "../../../../shared/ui/Icon"
import { goBack, goTo } from "../../nav"
import { SurfaceButtons, SurfaceRows } from "../../rows/SurfaceRows"
import { LinkRow, Page, Section } from "../../rows/layout"
import { BarMap, HiddenItems } from "./BarMap"
import { BatteryScreen } from "./Battery"
import { EdgeScreen } from "./EdgeScreen"
import { ItemScreen } from "./ItemOptions"
import { edgeName, modules } from "./items"

export const barScreens = ["top", "bottom", "items", "battery", ...MODULES]

export function BarScreen({ id }: { id: string }) {
    if (id === "top" || id === "bottom") return <EdgeScreen edge={id} />
    if (id === "battery") return <BatteryScreen />
    if (id === "items") {
        return (
            <Page
                title="All items"
                icon="crop_16_9"
                hint="Items with a background of their own keep it"
                onBack={goBack}
                end={(<SurfaceButtons ids={["items"]} />) as JSX.Element}
            >
                <SurfaceRows id="items" />
            </Page>
        )
    }
    return <ItemScreen id={id as BarModule} />
}

function BarSection({ edge }: { edge: Edge }) {
    return (
        <Section title={edgeName(edge)}>
            <BarMap edge={edge} />
            <LinkRow title="Shape, size and background" icon="format_paint" visible={hasBar(edge)} onClicked={() => goTo(`bar/${edge}`)} />
        </Section>
    )
}

export default function BarPage() {
    return (
        <Page title="Bar" hint="Drag items to where you want them. Click one to customize it.">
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
            <BarSection edge="top" />
            <BarSection edge="bottom" />
            <Section title="Hidden items">
                <HiddenItems />
            </Section>
            <Section title="On both bars">
                <LinkRow title="All items" hint="Background, corners and text of all of them" icon="crop_16_9" onClicked={() => goTo("bar/items")} />
                <LinkRow
                    title="Battery"
                    hint="Colors, percentage, charge line and filled bar"
                    icon="battery_5_bar"
                    visible={batteryPresent}
                    onClicked={() => goTo("bar/battery")}
                />
            </Section>
        </Page>
    )
}
