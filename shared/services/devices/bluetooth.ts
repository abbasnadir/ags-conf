// Bluetooth state, icon and label.
import Gio from "gi://Gio"
import AstalBluetooth from "gi://AstalBluetooth"
import { createBinding, createComputed } from "gnim"

// gjs doesn't turn these into promises on its own.
Gio._promisify(AstalBluetooth.Device.prototype, "connect_device", "connect_device_finish")
Gio._promisify(AstalBluetooth.Device.prototype, "disconnect_device", "disconnect_device_finish")

export const bluetooth = AstalBluetooth.get_default()

export const btPowered = createBinding(bluetooth, "isPowered")
export const btConnected = createBinding(bluetooth, "isConnected")
const btDevices = createBinding(bluetooth, "devices")

export const btIcon = createComputed(() => {
    if (!btPowered()) return "bluetooth_disabled"
    return btConnected() ? "bluetooth_connected" : "bluetooth"
})

export const btLabel = createComputed(() => {
    if (!btPowered()) return "Off"
    const connected = btDevices().filter((d) => createBinding(d, "connected")())
    if (connected.length === 0) return "No devices"
    return connected.length === 1 ? connected[0].alias : `${connected.length} devices`
})
