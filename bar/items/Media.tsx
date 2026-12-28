// The song that is playing. Click for the player, middle click to pause, scroll to skip.
import AstalMpris from "gi://AstalMpris"
import { With, createBinding, createComputed } from "gnim"
import { pictureStyle } from "../../shared/lib/image"
import { oneLine } from "../../shared/lib/outside-text"
import { activePlayer } from "../../shared/services/desktop/media"
import { popupOpen, togglePopup } from "../../shared/services/popups"
import { itemOption } from "../../shared/settings/bar"
import { Icon } from "../../shared/ui/Icon"
import { onMiddleClick, onScroll } from "../../shared/ui/gestures"

export function Media() {
    const length = itemOption("media", "length", 36)
    const showTitle = itemOption("media", "title", true)
    return (
        <box class="media-mini-wrap" visible={activePlayer((p) => !!p)}>
            <With value={activePlayer}>
                {(p: AstalMpris.Player | null) =>
                    p && (
                        <button
                            class={popupOpen("media")((o) => `bar-group media-mini ${o ? "active" : ""}`)}
                            onClicked={() => togglePopup("media")}
                            $={(self) => {
                                onMiddleClick(self, () => p.play_pause())
                                onScroll(self, (dy) => (dy > 0 ? p.next() : p.previous()))
                            }}
                        >
                            <box spacing={8}>
                                <overlay>
                                    <box
                                        class="media-mini-art"
                                        css={createBinding(p, "coverArt")(pictureStyle)}
                                    />
                                    <Icon
                                        $type="overlay"
                                        name={createBinding(p, "playbackStatus")((s) =>
                                            s === AstalMpris.PlaybackStatus.PLAYING ? "pause" : "play_arrow",
                                        )}
                                        size={14}
                                        class="media-mini-state"
                                    />
                                </overlay>
                                <label
                                    class="media-mini-title"
                                    visible={showTitle.get}
                                    label={createComputed(() => {
                                        const title = createBinding(p, "title")() || "Unknown"
                                        const artist = createBinding(p, "artist")()
                                        return oneLine(artist ? `${title} · ${artist}` : title, length())
                                    })}
                                />
                            </box>
                        </button>
                    )
                }
            </With>
        </box>
    )
}
