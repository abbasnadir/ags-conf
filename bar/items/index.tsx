// Every item the bar can show. To add one: docs/adding-features.md
import { Gtk } from "ags/gtk4"
import { launch, shellQuote } from "../../shared/lib/util"
import { Edge } from "../../shared/settings/bar"
import { BarModule } from "../../shared/settings/bar-layouts"
import { commandOption } from "../../shared/settings/commands"
import { Ai } from "./Ai"
import { Clock } from "./Clock"
import { Launcher } from "./Launcher"
import { Media } from "./Media"
import { Notifications } from "./Notifications"
import { Power } from "./Power"
import Tray from "./Tray"
import { WindowTitle } from "./WindowTitle"
import { Status } from "./status/Status"
import Workspaces from "./workspaces/Workspaces"

/** The widget of every item. The names, icons and texts for Customize are in shared/settings/bar.ts. */
const ITEMS: Record<BarModule, (props: { monitor: string; edge: Edge }) => JSX.Element> = {
    launcher: () => <Launcher />,
    workspaces: ({ monitor, edge }) => <Workspaces monitor={monitor} edge={edge} />,
    window: () => <WindowTitle />,
    clock: () => <Clock />,
    media: () => <Media />,
    tray: () => <Tray />,
    status: () => <Status />,
    notifications: () => <Notifications />,
    ai: () => <Ai />,
    power: () => <Power />,
}

/** Name the widget for its CSS rules (shared/services/look/css/item-css.ts) and add the custom click commands. */
export function createItem(id: BarModule, props: { monitor: string; edge: Edge }) {
    const widget = ITEMS[id](props) as Gtk.Widget
    widget.name = `item-${id}`
    for (const [button, name] of [[2, "middle"], [3, "right"]] as const) {
        const cmd = commandOption(`item:${id}:${name}`)
        const click = new Gtk.GestureClick({ button, propagationPhase: Gtk.PropagationPhase.CAPTURE })
        click.connect("pressed", (g) => {
            // Without a command, the item's own middle/right click keeps working.
            if (!cmd.peek()) return void g.set_state(Gtk.EventSequenceState.DENIED)
            g.set_state(Gtk.EventSequenceState.CLAIMED)
            launch(`bash -c ${shellQuote(cmd.peek())}`)
        })
        widget.add_controller(click)
    }
    return widget
}
