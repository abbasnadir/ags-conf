// The time of the lock screen, also as an example in Customize. The parts for a clock with hands can't be seen until custom CSS gives
// them a size and a color.
import { Gtk } from "ags/gtk4"
import { Accessor } from "gnim"

const { CENTER, FILL } = Gtk.Align

/** `time` is what it says. A style can hide that and draw hands instead. */
export function Dial({ time, visible = true }: { time: string | Accessor<string>; visible?: boolean | Accessor<boolean> }) {
    const part = (name: string) => <box $type="overlay" class={name} halign={CENTER} valign={CENTER} />
    return (
        <overlay
            class="lock-dial"
            halign={CENTER}
            visible={visible}
            $={(self) => {
                // The time gives it its size.
                const label = (<label class="lock-time" label={time} justify={Gtk.Justification.CENTER} halign={CENTER} valign={CENTER} />) as Gtk.Widget
                self.add_overlay(label)
                self.set_measure_overlay(label, true)
            }}
        >
            <box class="lock-marks" halign={FILL} valign={FILL} />
            {part("lock-hour")}
            {part("lock-minute")}
            {part("lock-second")}
            {part("lock-cap")}
        </overlay>
    ) as Gtk.Widget
}
