import { Gtk } from "ags/gtk4"
import AstalTray from "gi://AstalTray"
import { For, createBinding, onCleanup } from "gnim"

const tray = AstalTray.get_default()

function TrayItem({ item }: { item: AstalTray.TrayItem }) {
    return (
        <box
            class="tray-item"
            tooltipMarkup={createBinding(item, "tooltipMarkup")}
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
            <image gicon={createBinding(item, "gicon")} pixelSize={16} />
        </box>
    )
}

export default function Tray() {
    const items = createBinding(tray, "items")
    return (
        <box class="bar-group tray" spacing={2} visible={items((i) => i.length > 0)}>
            <For each={items} id={(i) => i.itemId}>
                {(item) => <TrayItem item={item} />}
            </For>
        </box>
    )
}
