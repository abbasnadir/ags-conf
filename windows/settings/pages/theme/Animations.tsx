// Animations of the shell and of Hyprland.
import { Gtk } from "ags/gtk4"
import { settings } from "../../../../shared/settings/options"
import { WorkspaceAnimation } from "../../../../shared/settings/types"
import { ChoiceRow } from "../../rows/controls"
import { Section } from "../../rows/layout"

const { animations } = settings

const WORKSPACES: { id: WorkspaceAnimation; label: string }[] = [
    { id: "config", label: "My config" },
    { id: "slide", label: "Slide" },
    { id: "slidevert", label: "Slide up" },
    { id: "glide", label: "Glide" },
    { id: "fade", label: "Fade" },
    { id: "none", label: "None" },
]

export function Animations() {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={18}>
            <Section title="Animations of the shell">
                <ChoiceRow
                    title="Speed"
                    option={animations.speed}
                    options={[
                        { id: "off", label: "Off" },
                        { id: "fast", label: "Fast" },
                        { id: "normal", label: "Normal" },
                        { id: "slow", label: "Slow" },
                    ]}
                />
                <ChoiceRow
                    title="Sidebar and popups"
                    option={animations.popups}
                    options={[
                        { id: "slide", label: "Slide" },
                        { id: "fade", label: "Fade" },
                        { id: "swing", label: "Swing" },
                    ]}
                />
            </Section>
            <Section title="Animations of windows" hint="My config leaves it to hyprland.lua">
                <ChoiceRow
                    title="Opening and closing"
                    option={animations.windows}
                    options={[
                        { id: "config", label: "My config" },
                        { id: "pop", label: "Pop" },
                        { id: "slide", label: "Slide" },
                        { id: "unfold", label: "Unfold" },
                        { id: "none", label: "None" },
                    ]}
                />
                <ChoiceRow title="Switching workspaces" option={animations.workspaces} options={WORKSPACES} />
                <ChoiceRow title="Magic workspaces" option={animations.magic} options={WORKSPACES} />
            </Section>
        </box>
    )
}
