// Button for the power menu.
import { togglePopup } from "../../shared/services/popups"
import { itemOption } from "../../shared/settings/bar"
import { Icon } from "../../shared/ui/Icon"

export function Power() {
    return (
        <button class="bar-button" tooltipText="Power" onClicked={() => togglePopup("session")}>
            <Icon name={itemOption("power", "icon", "power_settings_new").get} size={20} />
        </button>
    )
}
