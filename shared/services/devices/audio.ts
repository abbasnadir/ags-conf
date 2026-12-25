// Speaker and microphone: volume, mute and icons.
import AstalWp from "gi://AstalWp"
import { createBinding, createComputed } from "gnim"

const wp = AstalWp.get_default()!
export const audio = wp.audio

export const speaker = createBinding(audio, "defaultSpeaker")
export const microphone = createBinding(audio, "defaultMicrophone")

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

export function toggleMute(endpoint: AstalWp.Endpoint | null) {
    if (endpoint) endpoint.mute = !endpoint.mute
}

export function changeVolume(endpoint: AstalWp.Endpoint | null, delta: number) {
    if (!endpoint) return
    endpoint.volume = Math.max(0, Math.min(1.5, endpoint.volume + delta))
    if (endpoint.mute && delta > 0) endpoint.mute = false
}
