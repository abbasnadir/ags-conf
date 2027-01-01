// Animations of the shell and of Hyprland.
import { settings } from "../../../../shared/settings/options"
import { WorkspaceAnimation } from "../../../../shared/settings/types"
import { ChoiceRow } from "../../rows/controls"
import { Section } from "../../rows/layout"
import { ScopeButton } from "../../rows/ScopeButton"

const { animations } = settings

const WORKSPACES: { id: WorkspaceAnimation; label: string }[] = [
    { id: "config", label: "Default" },
    { id: "slide", label: "Slide" },
    { id: "slidevert", label: "Slide up" },
    { id: "glide", label: "Glide" },
    { id: "fade", label: "Fade" },
    { id: "none", label: "None" },
]

export function Animations() {
    return (
        <Section folded title="Animations" end={(<ScopeButton id="animations" />) as JSX.Element}>
            <ChoiceRow
                title="Sidebar and popups"
                option={animations.popups}
                options={[
                    { id: "slide", label: "Slide" },
                    { id: "fade", label: "Fade" },
                    { id: "swing", label: "Swing" },
                ]}
            />
            <ChoiceRow
                title="Opening and closing windows"
                hint="If you choose Default, the shell uses the animation from your hyprland.lua."
                option={animations.windows}
                options={[
                    { id: "config", label: "Default" },
                    { id: "pop", label: "Pop" },
                    { id: "slide", label: "Slide" },
                    { id: "unfold", label: "Unfold" },
                    { id: "none", label: "None" },
                ]}
            />
            <ChoiceRow title="Switching workspaces" option={animations.workspaces} options={WORKSPACES} />
            <ChoiceRow title="Magic workspaces" option={animations.magic} options={WORKSPACES} />
        </Section>
    )
}
