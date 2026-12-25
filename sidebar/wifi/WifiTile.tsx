// Wi-Fi in the main page of the sidebar.
import { networkIcon, networkLabel, networkState, setWifiEnabled } from "../../shared/services/devices/network"
import { Tile } from "../Tile"
import { setPage } from "../navigation"

export function WifiTile() {
    return (
        <Tile
            name="wifi"
            icon={networkIcon}
            title="Wi-Fi"
            subtitle={networkLabel}
            active={networkState((n) => n.wifi && n.enabled)}
            onToggle={() => setWifiEnabled(!networkState.peek().enabled)}
            onExpand={() => setPage("wifi")}
        />
    )
}
