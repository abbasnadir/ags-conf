// Shows volume, microphone and brightness for a moment when they change.
import app from "ags/gtk4/app"
import { Astal, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createState, createComputed } from "gnim"
import { micMuted, micVolume, speakerIcon, speakerMuted, speakerVolume } from "../../shared/services/devices/audio"
import { brightness } from "../../shared/services/devices/brightness"
import { focusedGdkMonitor, popupOpen } from "../../shared/services/popups"
import { animated } from "../../shared/settings/animations"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { clickThrough } from "../../shared/ui/Popup"

type Kind = "volume" | "mic" | "brightness"

const [kind, setKind] = createState<Kind>("volume")
const [revealed, setRevealed] = createState(false)
let win: Astal.Window | null = null
let hideId: number | null = null
let ready = false

// Ignore the burst of notifications while services initialise.
GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2500, () => ((ready = true), GLib.SOURCE_REMOVE))

function showOsd(k: Kind) {
    if (!ready || !win || popupOpen("sidebar").peek()) return
    setKind(k)
    if (!win.visible) {
        const mon = focusedGdkMonitor()
        if (!mon) return
        win.gdkmonitor = mon
        win.visible = true
    }
    setRevealed(true)
    if (hideId !== null) GLib.source_remove(hideId)
    hideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, settings.osd.timeout.peek(), () => {
        setRevealed(false)
        hideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, animated(200).peek() + 50, () => {
            if (win) win.visible = false
            hideId = null
            return GLib.SOURCE_REMOVE
        })
        return GLib.SOURCE_REMOVE
    })
}

speakerVolume.subscribe(() => showOsd("volume"))
speakerMuted.subscribe(() => showOsd("volume"))
micMuted.subscribe(() => showOsd("mic"))
brightness.subscribe(() => showOsd("brightness"))

export default function Osd() {
    const atTop = settings.osd.position.get((p) => p === "top")
    const value = createComputed(() => {
        switch (kind()) {
            case "volume":
                return speakerMuted() ? 0 : speakerVolume()
            case "mic":
                return micMuted() ? 0 : micVolume()
            default:
                return brightness()
        }
    })

    const icon = createComputed(() => {
        switch (kind()) {
            case "volume":
                return speakerIcon()
            case "mic":
                return micMuted() ? "mic_off" : "mic"
            default: {
                const b = brightness()
                return b > 0.66 ? "brightness_high" : b > 0.33 ? "brightness_medium" : "brightness_low"
            }
        }
    })

    const label = createComputed(() => {
        if (kind() === "volume" && speakerMuted()) return "Muted"
        if (kind() === "mic" && micMuted()) return "Mic off"
        return `${Math.round(value() * 100)}`
    })

    return (
        <window
            name="osd"
            namespace="ags-osd"
            class="osd-window"
            visible={false}
            application={app}
            layer={Astal.Layer.OVERLAY}
            exclusivity={Astal.Exclusivity.NORMAL}
            keymode={Astal.Keymode.NONE}
            anchor={atTop((top) => (top ? Astal.WindowAnchor.TOP : Astal.WindowAnchor.BOTTOM))}
            $={(self) => {
                win = self
                clickThrough(self)
            }}
        >
            <revealer
                revealChild={revealed}
                transitionType={atTop((top) => (top ? Gtk.RevealerTransitionType.SLIDE_DOWN : Gtk.RevealerTransitionType.SLIDE_UP))}
                transitionDuration={animated(200)}
            >
                <box class="osd" spacing={12}>
                    <Icon name={icon} size={22} class="osd-icon" />
                    <levelbar
                        class={value((v) => `osd-level ${v > 1 ? "over" : ""}`)}
                        hexpand
                        valign={Gtk.Align.CENTER}
                        minValue={0}
                        maxValue={1}
                        value={value((v) => Math.min(1, v))}
                        widthRequest={220}
                    />
                    <label class="osd-label" label={label} widthChars={4} />
                </box>
            </revealer>
        </window>
    )
}
