// Music players, and which one the shell shows.
import AstalMpris from "gi://AstalMpris"
import { createBinding, createState, createComputed } from "gnim"

const mpris = AstalMpris.get_default()
export const players = createBinding(mpris, "players")

/** Player picked by the user in the media popup; falls back to whatever is playing. */
const [preferred, setPreferredPlayer] = createState<string>("")
export { setPreferredPlayer }

export const activePlayer = createComputed<AstalMpris.Player | null>(() => {
    const list = players()
    if (list.length === 0) return null
    const pick = list.find((p) => p.busName === preferred())
    if (pick) return pick
    const playing = list.find(
        (p) => createBinding(p, "playbackStatus")() === AstalMpris.PlaybackStatus.PLAYING,
    )
    return playing ?? list[0]
})
