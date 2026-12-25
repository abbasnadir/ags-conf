// Bluetooth in the main page of the sidebar.
import { bluetooth, btIcon, btLabel, btPowered } from "../../shared/services/devices/bluetooth"
import { Tile } from "../Tile"
import { setPage } from "../navigation"

export function BluetoothTile() {
    return (
        <Tile
            name="bluetooth"
            icon={btIcon}
            title="Bluetooth"
            subtitle={btLabel}
            active={btPowered}
            onToggle={() => {
                const a = bluetooth.adapter
                if (a) a.powered = !a.powered
            }}
            onExpand={() => setPage("bluetooth")}
        />
    )
}
