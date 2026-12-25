// The row with the Wi-Fi and Bluetooth tiles.
import { BluetoothTile } from "./bluetooth/BluetoothTile"
import { WifiTile } from "./wifi/WifiTile"

export function Connections() {
    return (
        <box spacing={8} homogeneous>
            <WifiTile />
            <BluetoothTile />
        </box>
    )
}
