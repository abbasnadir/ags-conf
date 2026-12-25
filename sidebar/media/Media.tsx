// Music player in the sidebar.
import { With } from "gnim"
import { activePlayer } from "../../shared/services/desktop/media"
import { PlayerCard } from "../../shared/ui/player/PlayerCard"

export function Media() {
    return (
        <box class="card sidebar-media" visible={activePlayer((p) => p !== null)}>
            <With value={activePlayer}>{(p) => p && <PlayerCard p={p} popup="sidebar" />}</With>
        </box>
    )
}
