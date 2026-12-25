// Shared reactive status (icons + labels) used by the bar, sidebar, OSD and lock screen.
import AstalBluetooth from "gi://AstalBluetooth"
import AstalBattery from "gi://AstalBattery"
import AstalWp from "gi://AstalWp"
import Gio from "gi://Gio"
import { createBinding, createComputed } from "gnim"
import { networkState } from "./network"

// gjs doesn't turn these into promises on its own.
Gio._promisify(AstalBluetooth.Device.prototype, "connect_device", "connect_device_finish")
Gio._promisify(AstalBluetooth.Device.prototype, "disconnect_device", "disconnect_device_finish")

export const bluetooth = AstalBluetooth.get_default()
export const battery = AstalBattery.get_default()
export const wp = AstalWp.get_default()!
export const audio = wp.audio

export const speaker = createBinding(audio, "defaultSpeaker")
export const microphone = createBinding(audio, "defaultMicrophone")

export function strengthIcon(s: number) {
    if (s > 75) return "signal_wifi_4_bar"
    if (s > 50) return "network_wifi_3_bar"
    if (s > 25) return "network_wifi_2_bar"
    return "network_wifi_1_bar"
}

export const networkIcon = networkState((n) => {
    if (n.wired) return "lan"
    if (!n.wifi || !n.enabled) return "wifi_off"
    if (n.connecting) return "wifi_find"
    if (!n.connected) return "signal_wifi_statusbar_not_connected"
    return strengthIcon(n.active?.strength ?? 0)
})

export const networkLabel = networkState((n) => {
    if (n.wired) return "Ethernet"
    if (!n.wifi || !n.enabled) return "Off"
    return n.connected && n.active ? n.active.ssid : "Not connected"
})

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

export function volumeIcon(volume: number, muted: boolean) {
    if (muted || volume <= 0.001) return "volume_off"
    if (volume < 0.34) return "volume_mute"
    if (volume < 0.67) return "volume_down"
    return "volume_up"
}

export const speakerVolume = createComputed(() => {
    const s = speaker()
    return s ? createBinding(s, "volume")() : 0
})
export const speakerMuted = createComputed(() => {
    const s = speaker()
    return s ? createBinding(s, "mute")() : true
})
export const speakerIcon = createComputed(() => volumeIcon(speakerVolume(), speakerMuted()))

export const micVolume = createComputed(() => {
    const m = microphone()
    return m ? createBinding(m, "volume")() : 0
})
export const micMuted = createComputed(() => {
    const m = microphone()
    return m ? createBinding(m, "mute")() : true
})

export const batteryPresent = createBinding(battery, "isPresent")
export const batteryPercent = createBinding(battery, "percentage")
export const batteryCharging = createBinding(battery, "charging")
export const onAC = createComputed(() => {
    const state = createBinding(battery, "state")()
    return state === AstalBattery.State.CHARGING || state === AstalBattery.State.FULLY_CHARGED || batteryCharging()
})

export const batteryIcon = createComputed(() => {
    const p = batteryPercent()
    if (batteryCharging()) return "battery_charging_full"
    if (p > 0.95) return "battery_full"
    const bars = Math.min(6, Math.max(0, Math.floor(p * 7)))
    return bars === 0 ? "battery_alert" : `battery_${bars}_bar`
})

export const batteryTime = createComputed(() => {
    const charging = batteryCharging()
    const secs = charging ? createBinding(battery, "timeToFull")() : createBinding(battery, "timeToEmpty")()
    if (!secs) return ""
    const h = Math.floor(secs / 3600)
    const m = Math.floor((secs % 3600) / 60)
    return `${h > 0 ? `${h}h ` : ""}${m}m ${charging ? "to full" : "left"}`
})

export function toggleMute(endpoint: AstalWp.Endpoint | null) {
    if (endpoint) endpoint.mute = !endpoint.mute
}

export function changeVolume(endpoint: AstalWp.Endpoint | null, delta: number) {
    if (!endpoint) return
    endpoint.volume = Math.max(0, Math.min(1.5, endpoint.volume + delta))
    if (endpoint.mute && delta > 0) endpoint.mute = false
}
