// Customize > Bar.
import { Gtk } from "ags/gtk4"
import { With } from "gnim"
import { MODULE_INFO, MODULES, slotModules } from "../../../../shared/settings/bar"
import { BAR_LAYOUTS, BAR_SLOTS, BarModule } from "../../../../shared/settings/bar-layouts"
import { Flow } from "../../../../shared/ui/Flow"
import { Icon } from "../../../../shared/ui/Icon"
import { Block, Page, Section } from "../../rows/layout"
import { BarMap, Chip, Position } from "./BarMap"
import { BarStyle } from "./BarStyle"
import { Battery } from "./Battery"
import ItemOptions from "./ItemOptions"
import { closeItem, modules, selected, slotOf } from "./items"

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
