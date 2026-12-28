// Icons of apps that run in the background.
import { Gtk } from "ags/gtk4"
import AstalTray from "gi://AstalTray"
import { createBinding, onCleanup, createState, createComputed, For } from "gnim"
import { simpleMarkup } from "../../shared/lib/outside-text"
import { itemOption } from "../../shared/settings/bar"
import { animated } from "../../shared/settings/animations"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"

const tray = AstalTray.get_default()

function TrayItem({ item }: { item: AstalTray.TrayItem }) {
    return (
        <box
            class="tray-item"
            tooltipMarkup={createBinding(item, "tooltipMarkup")((text) => simpleMarkup(text))}
            $={(self) => {
                let popover: Gtk.PopoverMenu | null = null

                const ensureMenu = () => {
                    if (!item.menuModel) return null
                    if (!popover) {
                        popover = Gtk.PopoverMenu.new_from_model(item.menuModel)
                        popover.set_parent(self)
                        popover.hasArrow = false
                    } else {
                        popover.menuModel = item.menuModel
                    }
                    if (item.actionGroup) popover.insert_action_group("dbusmenu", item.actionGroup)
                    return popover
                }

                const click = new Gtk.GestureClick({ button: 0 })
                click.connect("released", (g, _n, x, y) => {
                    const [, ax, ay] = self.translate_coordinates(self.get_root() as Gtk.Widget, x, y)
                    switch (g.get_current_button()) {
                        case 1:
                            if (item.isMenu) {
                                item.about_to_show()
                                ensureMenu()?.popup()
                            } else {
                                item.activate(ax, ay)
                            }
                            break
                        case 2:
                            item.secondary_activate(ax, ay)
                            break
                        case 3:
                            item.about_to_show()
                            ensureMenu()?.popup()
                            break
                    }
                })
                self.add_controller(click)

                onCleanup(() => {
                    popover?.unparent()
                    popover = null
                })
            }}
        >
            <image gicon={createBinding(item, "gicon")} pixelSize={itemOption("tray", "size", 16).get} />
        </box>
    )
}

export default function Tray() {
    const items = createBinding(tray, "items")
    const collapse = settings.bar.collapseTray
    const [expanded, setExpanded] = createState(false)
    return (
        <box class="bar-group tray" visible={items((i) => i.length > 0)}>
            <button
                class="tray-toggle"
                tooltipText={expanded((e) => (e ? "Hide tray icons" : "Show tray icons"))}
                visible={collapse.get}
                onClicked={() => setExpanded(!expanded.peek())}
            >
                <Icon name={expanded((e) => (e ? "chevron_right" : "chevron_left"))} size={18} />
            </button>
            <revealer
                transitionType={Gtk.RevealerTransitionType.SLIDE_LEFT}
                transitionDuration={animated(180)}
                revealChild={createComputed(() => !collapse() || expanded())}
            >
                <box spacing={2}>
                    <For each={items} id={(i) => i.itemId}>
                        {(item) => <TrayItem item={item} />}
                    </For>
                </box>
            </revealer>
        </box>
    )
}
