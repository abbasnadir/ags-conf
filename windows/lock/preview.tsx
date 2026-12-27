// Shows the lock screen without locking anything, for Customize.
import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { createRoot } from "gnim"
import { focusedGdkMonitor } from "../../shared/services/popups"
import { LockContent } from "./LockWindow"
import { pamDoor } from "./password"

let close: (() => void) | null = null

export const closePreview = () => close?.()

export function showPreview() {
    if (close) return
    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
    createRoot((dispose) => {
        const win = (
            <window
                visible
                name="lock-preview"
                namespace="ags-lock-preview"
                class="lock-window"
                application={app}
                gdkmonitor={focusedGdkMonitor()}
                layer={Astal.Layer.OVERLAY}
                exclusivity={Astal.Exclusivity.IGNORE}
                keymode={Astal.Keymode.EXCLUSIVE}
                anchor={TOP | BOTTOM | LEFT | RIGHT}
                $={(self) => {
                    const keys = new Gtk.EventControllerKey({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
                    keys.connect("key-pressed", (_, key) => key === Gdk.KEY_Escape && (closePreview(), true))
                    self.add_controller(keys)
                }}
            >
                <overlay>
                    <LockContent door={{ ...pamDoor, enter: closePreview }} preview />
                    <button $type="overlay" class="pill-button lock-preview-close" halign={Gtk.Align.END} valign={Gtk.Align.START} onClicked={closePreview}>
                        <label label="Close the preview (Esc)" />
                    </button>
                </overlay>
            </window>
        ) as Gtk.Window
        close = () => {
            close = null
            win.destroy()
            dispose()
        }
    })
}
