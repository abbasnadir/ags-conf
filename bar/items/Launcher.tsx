// Button that opens the overview.
import { popupOpen, togglePopup } from "../../shared/services/popups"
import { itemOption } from "../../shared/settings/bar"
import { Icon } from "../../shared/ui/Icon"

export function Launcher() {
    return (
        <button
            class={popupOpen("overview")((o) => `bar-button launcher-button ${o ? "active" : ""}`)}
            tooltipText="Overview (Super+Tab)"
            onClicked={() => togglePopup("overview")}
        >
            <Icon name={itemOption("launcher", "icon", "apps").get} size={20} />
        </button>
    )
}
