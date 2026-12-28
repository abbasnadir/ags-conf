// Music player window.
import { Gtk } from "ags/gtk4"
import AstalApps from "gi://AstalApps"
import type GioUnix from "gi://GioUnix"
import AstalMpris from "gi://AstalMpris"
import { With, createComputed, For, createBinding } from "gnim"
import { desktopIcon, gicon } from "../../shared/lib/app-icons"
import { getApps, launchApp } from "../../shared/lib/apps"
import { oneLine } from "../../shared/lib/outside-text"
import { activePlayer, players, setPreferredPlayer } from "../../shared/services/desktop/media"
import { closePopup } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { Popup } from "../../shared/ui/Popup"
import { PlayerCard, RoundPlayer } from "../../shared/ui/player/PlayerCard"

const MAX_APPS = 5

/** Installed apps that play music, the most used first. */
function musicApps(): AstalApps.Application[] {
    const isPlayer = (a: AstalApps.Application) => {
        const categories = ((a.app as unknown as GioUnix.DesktopAppInfo).get_categories() ?? "").split(";")
        return categories.includes("Music") || (categories.includes("Audio") && categories.includes("Player"))
    }
    return getApps()
        .get_list()
        .filter(isPlayer)
        .sort((a, b) => b.frequency - a.frequency)
        .slice(0, MAX_APPS)
}

function NothingPlaying() {
    return (
        <box class="empty-state" orientation={Gtk.Orientation.VERTICAL} spacing={12}>
            <box spacing={8} halign={Gtk.Align.CENTER}>
                <Icon name="music_off" size={24} class="dim" />
                <label class="dim" label="Nothing playing" />
            </box>
            <box spacing={8} halign={Gtk.Align.CENTER}>
                {musicApps().map((a) => (
                    <button
                        class="media-app"
                        tooltipText={`Open ${a.name}`}
                        onClicked={() => {
                            closePopup("media")
                            launchApp(a)
                        }}
                    >
                        <image gicon={gicon(desktopIcon(a))} pixelSize={32} />
                    </button>
                ))}
            </box>
        </box>
    )
}

export default function MediaPopup() {
    const multiple = players((list) => list.length > 1)
    const { style } = settings.media

    return (
        <Popup name="media" layout="top-center">
            {() => (
                <box
                    class="media-popup"
                    orientation={Gtk.Orientation.VERTICAL}
                    spacing={10}
                    widthRequest={style.get((s) => (s === "round" ? 340 : 440))}
                >
                    <With value={createComputed(() => ({ p: activePlayer(), round: style() === "round" }))}>
                        {({ p, round }: { p: AstalMpris.Player | null; round: boolean }) =>
                            !p ? <NothingPlaying /> : round ? <RoundPlayer p={p} popup="media" /> : <PlayerCard p={p} popup="media" />
                        }
                    </With>
                    <box class="media-players" spacing={6} halign={Gtk.Align.CENTER} visible={multiple}>
                        <For each={players} id={(p) => p.busName}>
                            {(p) => (
                                <button
                                    class={activePlayer((a) => `pill-button ${a?.busName === p.busName ? "primary" : ""}`)}
                                    onClicked={() => setPreferredPlayer(p.busName)}
                                >
                                    <label label={createBinding(p, "identity")((name) => oneLine(name, 40))} />
                                </button>
                            )}
                        </For>
                    </box>
                </box>
            )}
        </Popup>
    )
}
