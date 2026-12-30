// A widget that a style brings along: its parts lie on top of each other, and the style draws them.
import { Gtk } from "ags/gtk4"
import AstalMpris from "gi://AstalMpris"
import { Accessor, createBinding, createComputed, createState } from "gnim"
import { Side, StyleWidget as Definition, WidgetPart } from "../lib/css-widgets"
import { pictureStyle } from "../lib/image"
import { activePlayer } from "../services/desktop/media"
import { batteryCharging, batteryPresent } from "../services/devices/battery"
import { giveLive, liveText, usesOf } from "../services/look/live-values"
import { settings } from "../settings/options"

const { START, CENTER, END, FILL } = Gtk.Align

export const alignOf = (sides: Side[], start: Side, end: Side) => (sides.includes(start) ? START : sides.includes(end) ? END : CENTER)

const playing = createComputed(() => {
    const player = activePlayer()
    return !!player && createBinding(player, "playbackStatus")() === AstalMpris.PlaybackStatus.PLAYING
})

function Part({ part, isPrivate, isSeen }: { part: WidgetPart; isPrivate: Accessor<boolean>; isSeen: Accessor<boolean> }) {
    const place = {
        class: part.name,
        hexpand: true,
        vexpand: true,
        halign: part.fill ? FILL : alignOf(part.sides, "left", "right"),
        valign: part.fill ? FILL : alignOf(part.sides, "top", "bottom"),
    }
    // Only what others wrote can be too long. GTK also cuts texts that would fit when their letters are further apart.
    if (part.text !== null) return <label {...place} label={liveText(part.text, isPrivate, isSeen)} ellipsize={/\[(title|artist|album)\]/.test(part.text) ? 3 : 0} />
    if (!part.cover) return <box {...place} />
    const cover = createComputed(() => {
        const player = isPrivate() ? null : activePlayer()
        return player ? pictureStyle(createBinding(player, "coverArt")()) : ""
    })
    return <box {...place} css={cover} />
}

type Props = {
    widget: Definition
    where: string
    /** Live values that its rules use, when it isn't one of the styles that are on */
    uses?: Accessor<string[]>
}

export function StyleWidget({ widget, where, uses = usesOf(widget.name) }: Props) {
    const { name, width, height, parts } = widget
    const [isSeen, setSeen] = createState(false)
    const isPrivate = createComputed(() => where === "lock-screen" && !settings.lock.music())
    const states = createComputed(() =>
        [
            "style-widget",
            where,
            batteryPresent() ? "has-battery" : "",
            batteryCharging() ? "charging" : "",
            activePlayer() && !isPrivate() ? "has-song" : "",
            playing() && !isPrivate() ? "playing" : "",
        ].join(" "),
    )
    return (
        <overlay
            name={name}
            class={states}
            widthRequest={width}
            heightRequest={height}
            halign={CENTER}
            valign={CENTER}
            onMap={() => setSeen(true)}
            onUnmap={() => setSeen(false)}
            $={(self) => giveLive(self, uses)}
        >
            <box widthRequest={width} heightRequest={height} />
            {parts.map((part) => (
                <box $type="overlay" canTarget={false}>
                    <Part part={part} isPrivate={isPrivate} isSeen={isSeen} />
                </box>
            ))}
        </overlay>
    ) as Gtk.Widget
}
