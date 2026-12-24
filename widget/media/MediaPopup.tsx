import { Gtk } from "ags/gtk4"
import AstalMpris from "gi://AstalMpris"
import { For, With, createBinding, createComputed, createState, onCleanup } from "gnim"
import { Popup, whileOpen } from "../../lib/popup"
import { Icon, findIcon, gicon } from "../../lib/icons"
import { formatDuration } from "../../lib/util"
import { players, activePlayer, setPreferredPlayer } from "./players"

function PlayerCard({ p }: { p: AstalMpris.Player }) {
    const status = createBinding(p, "playbackStatus")
    const length = createBinding(p, "length")
    const art = createBinding(p, "coverArt")

    // Position isn't reliably notified by every player, so poll it while visible.
    const [position, setPosition] = createState(p.position)
    onCleanup(whileOpen("media", 1, () => setPosition(p.position)))

    const loopIcon = createBinding(p, "loopStatus")((l) =>
        l === AstalMpris.Loop.TRACK ? "repeat_one" : "repeat",
    )

    return (
        <box class="media-card" spacing={16}>
            <box
                class="media-art"
                valign={Gtk.Align.CENTER}
                css={art((a) => (a ? `background-image: url("file://${a}");` : ""))}
            >
                <box visible={art((a) => !a)} hexpand vexpand halign={Gtk.Align.CENTER} valign={Gtk.Align.CENTER}>
                    <Icon name="music_note" size={40} class="media-art-placeholder" />
                </box>
            </box>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={4} hexpand valign={Gtk.Align.CENTER}>
                <box spacing={6}>
                    {findIcon(p.entry) ? (
                        <image gicon={gicon(findIcon(p.entry)!)} pixelSize={14} />
                    ) : (
                        <Icon name="music_note" size={14} />
                    )}
                    <label class="media-player-name" label={createBinding(p, "identity")} halign={Gtk.Align.START} />
                </box>
                <label class="media-title" label={createBinding(p, "title")((t) => t || "Unknown title")} halign={Gtk.Align.START} ellipsize={3} maxWidthChars={28} />
                <label class="media-artist" label={createBinding(p, "artist")((a) => a || "Unknown artist")} halign={Gtk.Align.START} ellipsize={3} maxWidthChars={30} />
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
            </box>
        </box>
    )
}

export default function MediaPopup() {
    const multiple = players((list) => list.length > 1)

    return (
        <Popup name="media" layout="top-center">
            {() => (
                <box class="media-popup" orientation={Gtk.Orientation.VERTICAL} spacing={10} widthRequest={440}>
                    <With value={activePlayer}>
                        {(p: AstalMpris.Player | null) =>
                            p ? (
                                <PlayerCard p={p} />
                            ) : (
                                <box class="empty-state" spacing={8} halign={Gtk.Align.CENTER}>
                                    <Icon name="music_off" size={24} class="dim" />
                                    <label class="dim" label="Nothing playing" />
                                </box>
                            )
                        }
                    </With>
                    <box class="media-players" spacing={6} halign={Gtk.Align.CENTER} visible={multiple}>
                        <For each={players} id={(p) => p.busName}>
                            {(p) => (
                                <button
                                    class={activePlayer((a) => `pill-button ${a?.busName === p.busName ? "primary" : ""}`)}
                                    onClicked={() => setPreferredPlayer(p.busName)}
                                >
                                    <label label={createBinding(p, "identity")} />
                                </button>
                            )}
                        </For>
                    </box>
                </box>
            )}
        </Popup>
    )
}
