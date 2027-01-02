// The music player, as a card (sidebar) and round (media window).
import { Gtk } from "ags/gtk4"
import AstalMpris from "gi://AstalMpris"
import { createBinding, createState, onCleanup, Accessor } from "gnim"
import { findIcon, gicon } from "../../lib/app-icons"
import { pictureStyle } from "../../lib/pictures/image"
import { oneLine } from "../../lib/outside-text"
import { formatDuration } from "../../lib/util"
import { popupOpen, whileOpen } from "../../services/popups"
import { settings } from "../../settings/options"
import { Icon } from "../Icon"
import Waves from "./Waves"

/** Name of the app; opens its window when the app allows that. */
function PlayerName({ p, halign = Gtk.Align.START }: { p: AstalMpris.Player; halign?: Gtk.Align }) {
    const icon = findIcon(p.entry)
    return (
        <button class="media-player" halign={halign} sensitive={createBinding(p, "canRaise")} onClicked={() => p.raise()}>
            <box spacing={6}>
                {icon ? <image gicon={gicon(icon)} pixelSize={14} /> : <Icon name="music_note" size={14} />}
                <label class="media-player-name" label={createBinding(p, "identity")((name) => oneLine(name, 40))} />
            </box>
        </button>
    )
}

function Progress({ p, popup }: { p: AstalMpris.Player; popup: string }) {
    const length = createBinding(p, "length")
    // Position isn't reliably notified by every player, so poll it while visible.
    const [position, setPosition] = createState(p.position)
    onCleanup(whileOpen(popup, 1, () => setPosition(p.position)))
    return (
        <box class="media-progress" spacing={8} visible={length((l) => l > 0)}>
            <label class="media-time" label={position((t) => formatDuration(t))} />
            <slider
                hexpand
                min={0}
                max={length((l) => Math.max(1, l))}
                value={position}
                sensitive={createBinding(p, "canSeek")}
                onChangeValue={(_s, _scroll, v) => {
                    const pos = Math.max(0, Math.min(length.peek(), v))
                    p.position = pos
                    setPosition(pos)
                }}
            />
            <label class="media-time" label={length((t) => formatDuration(t))} />
        </box>
    )
}

function Controls({ p }: { p: AstalMpris.Player }) {
    const status = createBinding(p, "playbackStatus")
    const loopIcon = createBinding(p, "loopStatus")((l) => (l === AstalMpris.Loop.TRACK ? "repeat_one" : "repeat"))
    return (
        <box class="media-controls" spacing={6} halign={Gtk.Align.CENTER}>
            <button
                class={createBinding(p, "shuffleStatus")((s) => `icon-button ${s === AstalMpris.Shuffle.ON ? "active" : ""}`)}
                visible={createBinding(p, "shuffleStatus")((s) => s !== AstalMpris.Shuffle.UNSUPPORTED)}
                onClicked={() => p.shuffle()}
            >
                <Icon name="shuffle" size={18} />
            </button>
            <button class="icon-button" sensitive={createBinding(p, "canGoPrevious")} onClicked={() => p.previous()}>
                <Icon name="skip_previous" size={24} fill />
            </button>
            <button class="media-play" sensitive={createBinding(p, "canControl")} onClicked={() => p.play_pause()}>
                <Icon
                    name={status((s) => (s === AstalMpris.PlaybackStatus.PLAYING ? "pause" : "play_arrow"))}
                    size={28}
                    fill
                />
            </button>
            <button class="icon-button" sensitive={createBinding(p, "canGoNext")} onClicked={() => p.next()}>
                <Icon name="skip_next" size={24} fill />
            </button>
            <button
                class={createBinding(p, "loopStatus")((l) => `icon-button ${l !== AstalMpris.Loop.NONE ? "active" : ""}`)}
                visible={createBinding(p, "loopStatus")((l) => l !== AstalMpris.Loop.UNSUPPORTED)}
                onClicked={() => p.loop()}
            >
                <Icon name={loopIcon} size={18} />
            </button>
        </box>
    )
}

function Cover({ p, class: cls, size = -1 }: { p: AstalMpris.Player; class: string; size?: number | Accessor<number> }) {
    const art = createBinding(p, "coverArt")
    return (
        <box
            class={cls}
            halign={Gtk.Align.CENTER}
            valign={Gtk.Align.CENTER}
            widthRequest={size}
            heightRequest={size}
            css={art(pictureStyle)}
        >
            <box visible={art((a) => !a)} hexpand vexpand halign={Gtk.Align.CENTER} valign={Gtk.Align.CENTER}>
                <Icon name="music_note" size={40} class="media-art-placeholder" />
            </box>
        </box>
    )
}

type Props = {
    p: AstalMpris.Player
    /** popup it is shown in */
    popup: string
}

/** Cover on the left, everything else next to it. */
export function PlayerCard({ p, popup }: Props) {
    return (
        <box class="media-card" spacing={16}>
            <Cover p={p} class="media-art" />
            <box orientation={Gtk.Orientation.VERTICAL} spacing={4} hexpand valign={Gtk.Align.CENTER}>
                <PlayerName p={p} />
                <label class="media-title" label={createBinding(p, "title")((t) => oneLine(t) || "Unknown title")} halign={Gtk.Align.START} ellipsize={3} maxWidthChars={28} />
                <label class="media-artist" label={createBinding(p, "artist")((a) => oneLine(a) || "Unknown artist")} halign={Gtk.Align.START} ellipsize={3} maxWidthChars={30} />
                <Progress p={p} popup={popup} />
                <Controls p={p} />
            </box>
        </box>
    )
}

/** Round cover with waves around it. */
export function RoundPlayer({ p, popup }: Props) {
    const title = createBinding(p, "title")
    const artist = createBinding(p, "artist")
    return (
        <box class="media-card media-round" orientation={Gtk.Orientation.VERTICAL} spacing={4}>
            <overlay halign={Gtk.Align.CENTER}>
                <Waves p={p} open={popupOpen(popup)} />
                <box $type="overlay" halign={Gtk.Align.CENTER} valign={Gtk.Align.CENTER}>
                    <Cover p={p} class="media-art round" size={settings.media.coverSize.get} />
                </box>
            </overlay>
            <PlayerName p={p} halign={Gtk.Align.CENTER} />
            <label class="media-title" label={title((t) => oneLine(t) || "Unknown title")} halign={Gtk.Align.CENTER} ellipsize={3} maxWidthChars={30} />
            <label class="media-artist" label={artist((a) => oneLine(a) || "Unknown artist")} halign={Gtk.Align.CENTER} ellipsize={3} maxWidthChars={34} />
            <Progress p={p} popup={popup} />
            <Controls p={p} />
        </box>
    )
}
