// The bar window: one at the top and one at the bottom of every monitor, each with a left, center and right slot.
// What goes in the slots is set in Customize > Bar.
import app from "ags/gtk4/app"
import { Gtk, Gdk, Astal } from "ags/gtk4"
import { createComputed, For, onCleanup } from "gnim"
import { chargeFillCss } from "../shared/services/look/css/charge"
import { barUses, giveLive } from "../shared/services/look/css/live-values"
import { togglePopup } from "../shared/services/popups"
import { BARS, Edge, hasBar, slotModules } from "../shared/settings/bar"
import { BarModule } from "../shared/settings/bar-layouts"
import { settings } from "../shared/settings/options"
import { Decor } from "./Decor"
import { createItem } from "./items"

/** Right-click on an empty part of the bar opens the editor. */
function openEditorOnRightClick(bar: Gtk.Widget) {
    const click = new Gtk.GestureClick({ button: 3 })
    click.connect("released", (_g, _n, x, y) => {
        for (let w = bar.pick(x, y, Gtk.PickFlags.DEFAULT); w && w !== bar; w = w.get_parent()) {
            if (w.has_css_class("bar-group") || w.has_css_class("bar-button")) return
        }
        togglePopup("settings", "bar")
    })
    bar.add_controller(click)
}

export default function Bar({ gdkmonitor, edge }: { gdkmonitor: Gdk.Monitor; edge: Edge }) {
    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
    const monitor = gdkmonitor.get_connector() ?? ""
    const { height, style, spacing, gap: distance } = BARS[edge]
    const { modules } = settings.bar
    const gap = createComputed(() => (style() === "floating" ? distance() : 0))

    const slot = (name: "left" | "center" | "right") => (
        <box $type={name === "left" ? "start" : name === "right" ? "end" : "center"} spacing={spacing.get} valign={Gtk.Align.CENTER}>
            <For each={modules.get((l) => slotModules(l, `${edge}-${name}`))}>
                {(id: BarModule) => createItem(id, { monitor, edge })}
            </For>
        </box>
    )

    const bar = (
        <centerbox hexpand class={style.get((s) => `bar ${edge} ${s}`)} heightRequest={height.get} css={chargeFillCss(edge)} $={openEditorOnRightClick}>
            {slot("left")}
            {slot("center")}
            {slot("right")}
        </centerbox>
    ) as Gtk.Widget

    return (
        <window
            visible={hasBar(edge)}
            name={`bar-${edge}-${monitor}`}
            namespace="ags-bar"
            class="bar-window"
            gdkmonitor={gdkmonitor}
            application={app}
            layer={Astal.Layer.TOP}
            exclusivity={Astal.Exclusivity.EXCLUSIVE}
            anchor={(edge === "top" ? TOP : BOTTOM) | LEFT | RIGHT}
            marginTop={gap((g) => (edge === "top" ? g : 0))}
            marginBottom={gap((g) => (edge === "bottom" ? g : 0))}
            marginLeft={gap}
            marginRight={gap}
            $={(win) => {
                giveLive(win, barUses)
                // GTK windows grow with their content, but don't shrink again by themselves.
                const shrink = () => win.set_default_size(1, 1)
                for (const o of [height, BARS[edge].padding, style, modules]) onCleanup(o.get.subscribe(shrink))
            }}
        >
            <Gtk.Grid
                $={(self) => {
                    // The last one is drawn in front, so plants can lie over the bar at both edges.
                    self.attach(bar, 0, edge === "top" ? 0 : 1, 1, 1)
                    self.attach((<Decor edge={edge} monitor={monitor} bar={bar} />) as Gtk.Widget, 0, edge === "top" ? 1 : 0, 1, 1)
                }}
            />
        </window>
    )
}
