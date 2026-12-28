// Icon and title of the focused window.
import AstalHyprland from "gi://AstalHyprland"
import { createBinding, With, createComputed } from "gnim"
import { appIcon, gicon } from "../../shared/lib/app-icons"
import { hypr } from "../../shared/lib/hyprland"
import { oneLine } from "../../shared/lib/outside-text"
import { itemOption } from "../../shared/settings/bar"
import { settings } from "../../shared/settings/options"

export function WindowTitle() {
    const focused = createBinding(hypr, "focusedClient")
    return (
        <box class="active-window" visible={focused((c) => !!c)}>
            <With value={focused}>
                {(c: AstalHyprland.Client | null) =>
                    c && (
                        <box spacing={8}>
                            <image
                                visible={itemOption("window", "icon", true).get}
                                gicon={createBinding(c, "class")((cls) => gicon(appIcon(cls)))}
                                pixelSize={18}
                            />
                            <label
                                tooltipText={createBinding(c, "title")((t) => oneLine(t))}
                                label={createComputed(() => {
                                    const title = createBinding(c, "title")() || createBinding(c, "class")()
                                    return oneLine(title, settings.bar.titleLength())
                                })}
                            />
                        </box>
                    )
                }
            </With>
        </box>
    )
}
