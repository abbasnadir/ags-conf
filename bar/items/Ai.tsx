// Button for the AI chat.
import { toggleAi } from "../../shared/services/windows"
import { itemOption } from "../../shared/settings/bar"
import { Icon } from "../../shared/ui/Icon"

export function Ai() {
    return (
        <button class="bar-button" tooltipText="AI chat" onClicked={() => toggleAi()}>
            <Icon name={itemOption("ai", "icon", "smart_toy").get} size={20} />
        </button>
    )
}
