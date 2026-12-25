// How the lock screen looks.
import { Gtk, Gdk } from "ags/gtk4"
import GLib from "gi://GLib"
import AstalMpris from "gi://AstalMpris"
import { createState, onCleanup, With, createBinding } from "gnim"
import { isPicture, pictureStyle } from "../../shared/lib/image"
import { activePlayer } from "../../shared/services/desktop/media"
import { batteryIcon, batteryPercent, batteryPresent } from "../../shared/services/devices/battery"
import { btIcon } from "../../shared/services/devices/bluetooth"
import { networkIcon } from "../../shared/services/devices/network"
import { powerAction } from "../../shared/services/power/actions"
import { shortTime } from "../../shared/settings/clock"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { authenticate } from "./password"
import { checking, entries, message } from "./state"

function realName() {
    const name = GLib.get_real_name()
    return name && name !== "Unknown" ? name : GLib.get_user_name()
}

const FACE = `${GLib.get_home_dir()}/.face`

function Clock() {
    const [now, setNow] = createState(GLib.DateTime.new_now_local())
    const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => (setNow(GLib.DateTime.new_now_local()), GLib.SOURCE_CONTINUE))
    onCleanup(() => GLib.source_remove(id))
    return (
        <box orientation={Gtk.Orientation.VERTICAL} halign={Gtk.Align.CENTER}>
            <label class="lock-time" label={now((t) => t.format(shortTime().replace(" %p", ""))!)} />
            <label class="lock-date" label={now((t) => t.format("%A, %d %B")!)} />
        </box>
    )
}

function Media() {
    return (
        <box halign={Gtk.Align.CENTER}>
            <With value={activePlayer}>
                {(p: AstalMpris.Player | null) =>
                    p && (
                        <box class="lock-media" spacing={10}>
                            <box
                                class="lock-media-art"
                                css={createBinding(p, "coverArt")(pictureStyle)}
                            />
                            <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER}>
                                <label class="lock-media-title" label={createBinding(p, "title")} ellipsize={3} maxWidthChars={26} halign={Gtk.Align.START} />
                                <label class="lock-media-artist" label={createBinding(p, "artist")} ellipsize={3} maxWidthChars={26} halign={Gtk.Align.START} />
                            </box>
                            <button class="icon-button" onClicked={() => p.previous()}>
                                <Icon name="skip_previous" size={20} fill />
                            </button>
                            <button class="icon-button" onClicked={() => p.play_pause()}>
                                <Icon
                                    name={createBinding(p, "playbackStatus")((s) => (s === AstalMpris.PlaybackStatus.PLAYING ? "pause" : "play_arrow"))}
                                    size={22}
                                    fill
                                />
                            </button>
                            <button class="icon-button" onClicked={() => p.next()}>
                                <Icon name="skip_next" size={20} fill />
                            </button>
                        </box>
                    )
                }
            </With>
        </box>
    )
}

function PasswordBox() {
    const capsLock = createState(false)
    let entry: Gtk.PasswordEntry
    return (
        <box class="lock-auth" orientation={Gtk.Orientation.VERTICAL} spacing={10} halign={Gtk.Align.CENTER}>
            <box class="lock-avatar" halign={Gtk.Align.CENTER}>
                {isPicture(FACE) ? (
                    <box class="lock-avatar-img" css={pictureStyle(FACE)} />
                ) : (
                    <box hexpand halign={Gtk.Align.CENTER}>
                        <Icon name="person" size={44} fill />
                    </box>
                )}
            </box>
            <label class="lock-user" label={realName()} />
            <box class="lock-entry-box" spacing={8}>
                <Icon name="lock" size={18} class="dim" />
                <Gtk.PasswordEntry
                    class="lock-entry"
                    hexpand
                    placeholderText="Password"
                    showPeekIcon
                    sensitive={checking((c) => !c)}
                    $={(self) => {
                        entry = self
                        entries.push(self)
                        onCleanup(() => {
                            const i = entries.indexOf(self)
                            if (i >= 0) entries.splice(i, 1)
                        })
                        self.connect("activate", () => authenticate(self.text))
                        const kb = Gdk.Display.get_default()?.get_default_seat()?.get_keyboard()
                        if (kb) {
                            capsLock[1](kb.capsLockState)
                            const id = kb.connect("notify::caps-lock-state", () => capsLock[1](kb.capsLockState))
                            onCleanup(() => kb.disconnect(id))
                        }
                    }}
                />
                <button
                    class="lock-submit"
                    sensitive={checking((c) => !c)}
                    onClicked={() => authenticate(entry.text)}
                >
                    <Icon name={checking((c) => (c ? "hourglass_top" : "arrow_forward"))} size={20} />
                </button>
            </box>
            <label class="lock-message" label={message} visible={message((m) => m !== "")} />
            <label class="lock-caps" label="Caps Lock is on" visible={capsLock[0]} />
        </box>
    )
}

export function LockWindow() {
    return (
        <Gtk.Window class="lock-window" decorated={false}>
            <overlay>
                <box
                    class="lock-background"
                    hexpand
                    vexpand
                    css={pictureStyle(settings.wallpaper.current.peek())}
                />
                <box $type="overlay" class="lock-scrim" hexpand vexpand />
                <box $type="overlay" orientation={Gtk.Orientation.VERTICAL} class="lock-content">
                    <box vexpand valign={Gtk.Align.START} halign={Gtk.Align.CENTER} class="lock-top">
                        <Media />
                    </box>
                    <box orientation={Gtk.Orientation.VERTICAL} spacing={36} valign={Gtk.Align.CENTER} vexpand>
                        <Clock />
                        <PasswordBox />
                    </box>
                    <centerbox class="lock-bottom" valign={Gtk.Align.END} vexpand>
                        <box $type="start" spacing={14} class="lock-status">
                            <box spacing={4} visible={batteryPresent}>
                                <Icon name={batteryIcon} size={18} />
                                <label label={batteryPercent((p) => `${Math.round(p * 100)}%`)} />
                            </box>
                            <Icon name={networkIcon} size={18} />
                            <Icon name={btIcon} size={18} />
                        </box>
                        <box $type="end" spacing={8}>
                            <button class="lock-power" tooltipText="Sleep" onClicked={() => powerAction("sleep")}>
                                <Icon name="bedtime" size={20} />
                            </button>
                            <button class="lock-power" tooltipText="Restart" onClicked={() => powerAction("reboot")}>
                                <Icon name="restart_alt" size={20} />
                            </button>
                            <button class="lock-power" tooltipText="Shut down" onClicked={() => powerAction("poweroff")}>
                                <Icon name="power_settings_new" size={20} />
                            </button>
                        </box>
                    </centerbox>
                </box>
            </overlay>
        </Gtk.Window>
    ) as Gtk.Window
}
