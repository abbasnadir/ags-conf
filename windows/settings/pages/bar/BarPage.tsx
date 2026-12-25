// Customize > Bar.
import { Gtk } from "ags/gtk4"
import { With } from "gnim"
import { MODULE_INFO, slotModules } from "../../../../shared/settings/bar"
import { BAR_LAYOUTS, BAR_SLOTS, BarModule } from "../../../../shared/settings/bar-layouts"
import { Icon } from "../../../../shared/ui/Icon"
import { goBack } from "../../nav"
import { Block, Page, Section } from "../../rows/layout"
import { BarMap, HiddenItems } from "./BarMap"
import { BarStyle } from "./BarStyle"
import { Battery } from "./Battery"
import ItemOptions from "./ItemOptions"
import { modules, selected } from "./items"

function Detail({ id }: { id: BarModule }) {
    return (
        <Page title={MODULE_INFO[id].label} icon={MODULE_INFO[id].icon} onBack={goBack}>
            <ItemOptions id={id} />
        </Page>
    )
}

export default function BarPage() {
    return (
        <box>
            <Page title="Bar" hint="Drag items to where you want them. Click one to customize it." visible={selected((s) => s === null)}>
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
                    <HiddenItems />
                </Section>
                <BarStyle />
                <Battery />
            </Page>
            <box visible={selected((s) => s !== null)} hexpand>
                <With value={selected}>{(id) => id && MODULE_INFO[id] && <Detail id={id} />}</With>
            </box>
        </box>
    )
}
