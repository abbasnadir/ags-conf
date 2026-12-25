// Sound, brightness and fans.
import { changeVolume, microphone, speaker, toggleMute } from "../shared/services/devices/audio"
import { brightness, setBrightness } from "../shared/services/devices/brightness"
import { FanMode, setFan } from "../shared/services/devices/fans"
import { Commands } from "./types"

const STEP = 0.05

export const deviceCommands: Commands = {
    volume(change) {
        const s = speaker.peek()
        if (change === "up") changeVolume(s, STEP)
        else if (change === "down") changeVolume(s, -STEP)
        else if (change === "mute") toggleMute(s)
    },
    mic: () => toggleMute(microphone.peek()),
    brightness: (change) => setBrightness(brightness.peek() + (change === "down" ? -STEP : STEP)),
    fan: (mode = "auto") =>
        setFan(mode as FanMode) ? "ok" : "fan control not writable (install the udev rule)",
}
