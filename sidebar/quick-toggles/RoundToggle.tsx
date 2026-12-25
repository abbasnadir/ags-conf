// One round on/off button.
import { Accessor } from "gnim"
import { Icon } from "../../shared/ui/Icon"
import { MaybeAcc } from "../Tile"

export function RoundToggle({
    icon,
    tooltip,
    active,
    onClicked,
}: {
    icon: MaybeAcc<string>
    tooltip: MaybeAcc<string>
    active: Accessor<boolean>
    onClicked: () => void
}) {
    return (
        <button
            class={active((a) => `round-toggle ${a ? "active" : ""}`)}
            tooltipText={tooltip}
            onClicked={onClicked}
            hexpand
        >
            <Icon name={icon} size={20} fill={active} />
        </button>
    )
}
