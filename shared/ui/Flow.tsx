// Lays out children in rows and wraps them when they don't fit.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, With } from "gnim"

/**
 * Wrapping list for items that can change. It is rebuilt every time, because a FlowBox wraps its
 * children in extra widgets that <For> can't take out again.
 */
export function Flow({
    items,
    perLine,
    minPerLine = 1,
    spacing = 6,
    children,
}: {
    items: Accessor<string[]>
    perLine: number
    minPerLine?: number
    spacing?: number
    children: (id: string) => JSX.Element
}) {
    const key = createComputed(() => JSON.stringify(items()))
    return (
        <box>
            <With value={key}>
                {(k) => (
                    <Gtk.FlowBox
                        hexpand
                        selectionMode={Gtk.SelectionMode.NONE}
                        minChildrenPerLine={minPerLine}
                        maxChildrenPerLine={perLine}
                        homogeneous={minPerLine === perLine}
                        columnSpacing={spacing}
                        rowSpacing={spacing}
                    >
                        {(JSON.parse(k) as string[]).map(children)}
                    </Gtk.FlowBox>
                )}
            </With>
        </box>
    )
}
