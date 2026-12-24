import app from "ags/gtk4/app"
import { Astal, Gtk } from "ags/gtk4"
import { createState, createComputed } from "gnim"
import GLib from "gi://GLib"
import { Icon } from "../../lib/icons"
import { clickThrough } from "../bar/BatteryStrip"
import { popupOpen, focusedGdkMonitor } from "../../lib/popup"
import { brightness } from "../../services/system"
import * as status from "../../services/status"

type Kind = "volume" | "mic" | "brightness"

const [kind, setKind] = createState<Kind>("volume")
const [revealed, setRevealed] = createState(false)
let win: Astal.Window | null = null
let hideId: number | null = null
let ready = false

// Ignore the burst of notifications while services initialise.
GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2500, () => ((ready = true), GLib.SOURCE_REMOVE))

export function showOsd(k: Kind) {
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
    hideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
        setRevealed(false)
        hideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            if (win) win.visible = false
            hideId = null
            return GLib.SOURCE_REMOVE
        })
        return GLib.SOURCE_REMOVE
    })
}

status.speakerVolume.subscribe(() => showOsd("volume"))
status.speakerMuted.subscribe(() => showOsd("volume"))
status.micMuted.subscribe(() => showOsd("mic"))
brightness.subscribe(() => showOsd("brightness"))

export default function Osd() {
    const value = createComputed(() => {
        switch (kind()) {
            case "volume":
                return status.speakerMuted() ? 0 : status.speakerVolume()
            case "mic":
                return status.micMuted() ? 0 : status.micVolume()
            default:
                return brightness()
        }
    })

    const icon = createComputed(() => {
        switch (kind()) {
            case "volume":
                return status.speakerIcon()
            case "mic":
                return status.micMuted() ? "mic_off" : "mic"
            default: {
                const b = brightness()
                return b > 0.66 ? "brightness_high" : b > 0.33 ? "brightness_medium" : "brightness_low"
            }
        }
    })

    const label = createComputed(() => {
        if (kind() === "volume" && status.speakerMuted()) return "Muted"
        if (kind() === "mic" && status.micMuted()) return "Mic off"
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
            anchor={Astal.WindowAnchor.TOP}
            $={(self) => {
                win = self
                clickThrough(self)
            }}
        >
            <revealer
                revealChild={revealed}
                transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN}
                transitionDuration={200}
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
