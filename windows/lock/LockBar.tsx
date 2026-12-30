// Music, status and buttons on the lock screen. hyprlock can't show that something is under the mouse or was clicked, so
// the shell draws them over it, which system/shell.lua allows for this window. The password is only for hyprlock: this
// never gets the keyboard.
import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import AstalMpris from "gi://AstalMpris"
import { Accessor, createBinding, createComputed, createState, For, onCleanup, With } from "gnim"
import { hstate } from "../../shared/lib/hyprland"
import { pictureStyle } from "../../shared/lib/image"
import { oneLine } from "../../shared/lib/outside-text"
import { activePlayer } from "../../shared/services/desktop/media"
import { chooseDesktop, loginState, refreshLoginState } from "../../shared/services/look/login-look"
import { logOut } from "../../shared/services/power/actions"
import { locked } from "../../shared/services/windows"
import { animated } from "../../shared/settings/animations"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { perMonitor } from "../../shared/ui/per-monitor"
import { findDesktops } from "./desktops"
import { ActionButton, BottomRow } from "./parts"
import { ownLook } from "./run"
import { canSwitchUser, goToSession, OtherSession, otherSessions, switchUser } from "./sessions"

const { lock } = settings

function Media() {
    return (
        <box halign={Gtk.Align.CENTER} valign={Gtk.Align.CENTER} visible={lock.music.get}>
            <With value={activePlayer}>
                {(p: AstalMpris.Player | null) =>
                    p && (
                        <box class="lock-media" spacing={10}>
                            <box class="lock-media-art" css={createBinding(p, "coverArt")(pictureStyle)} />
                            <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER}>
                                <label class="lock-media-title" label={createBinding(p, "title")((t) => oneLine(t))} ellipsize={3} maxWidthChars={26} halign={Gtk.Align.START} />
                                <label class="lock-media-artist" label={createBinding(p, "artist")((a) => oneLine(a))} ellipsize={3} maxWidthChars={26} halign={Gtk.Align.START} />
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

const [others, setOthers] = createState<OtherSession[]>([])
const [canSwitch, setCanSwitch] = createState(false)
const [desktops, setDesktops] = createState<{ id: string; name: string }[]>([])

function lookForSessions() {
    otherSessions().then(setOthers)
    canSwitchUser().then(setCanSwitch)
    setDesktops(findDesktops())
    refreshLoginState()
}

async function leave(desktop?: string) {
    if (desktop) chooseDesktop(desktop)
    return logOut()
}

function Sessions() {
    // Only the login screen of the shell can be told which desktop comes next.
    const choices = createComputed(() => (loginState() === "on" && desktops().length > 1 ? desktops() : []))
    return (
        <box class="lock-sessions" orientation={Gtk.Orientation.VERTICAL} spacing={8} halign={Gtk.Align.END}>
            <For each={others}>
                {(s: OtherSession) => (
                    <ActionButton icon="person" label={[s.user, s.desktop].filter(Boolean).join(" · ")} busy="Switching" run={() => goToSession(s.id)} />
                )}
            </For>
            <box visible={canSwitch}>
                <ActionButton icon="switch_account" label="Another user" busy="Switching" run={switchUser} />
            </box>
            <For each={choices}>
                {(d: { id: string; name: string }) => (
                    <ActionButton icon="desktop_windows" label={`Log out and start ${d.name}`} sure="Your apps will close. Click again" busy="Logging out" run={() => leave(d.id)} />
                )}
            </For>
            <box visible={choices((c) => !c.length)}>
                <ActionButton icon="logout" label="Log out" sure="Your apps will close. Click again" busy="Logging out" run={() => leave()} />
            </box>
        </box>
    )
}

/** `there` is whether it takes room, `shown` is for the styles, which let it come and go. */
function createFade(duration: Accessor<number>) {
    const [there, setThere] = createState(false)
    const [shown, setShown] = createState(false)
    let timer: ReturnType<typeof setTimeout> | null = null
    const set = (on: boolean) => {
        if (timer) clearTimeout(timer)
        if (on) setThere(true)
        else setShown(false)
        // Styles only move from one frame to the next one.
        timer = setTimeout(() => ((timer = null), on ? setShown(true) : setThere(false)), on ? 30 : duration.peek())
    }
    onCleanup(() => timer && clearTimeout(timer))
    return { there, shown, set }
}

/** Has room for the menu from the start. A window that changes its size moves the buttons and forgets the mouse. */
const HEIGHT = 400

/** Whether the screen is locked and `monitor` is one with the clock and the password */
export const hasLockParts = (monitor: Gdk.Monitor) =>
    createComputed(() => {
        const chosen = lock.screen()
        const here = !hstate().monitors.some((m) => m.name === chosen) || monitor.get_connector() === chosen
        return locked() && !ownLook() && here
    })

function LockBar({ monitor }: { monitor: Gdk.Monitor }) {
    const menu = createFade(animated(180))
    const all = createFade(animated(0))
    const { BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
    return (
        <window
            visible={hasLockParts(monitor)}
            name={`lock-${monitor.get_connector()}`}
            namespace="ags-lock"
            class="lock-bar"
            application={app}
            gdkmonitor={monitor}
            layer={Astal.Layer.OVERLAY}
            exclusivity={Astal.Exclusivity.IGNORE}
            keymode={Astal.Keymode.NONE}
            anchor={BOTTOM | LEFT | RIGHT}
            onNotifyVisible={(self) => {
                menu.set(false)
                all.set(self.visible)
            }}
        >
            <box heightRequest={HEIGHT} orientation={Gtk.Orientation.VERTICAL}>
                <box class={all.shown((on) => `lock-content lock-rise ${on ? "shown" : ""}`)} orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.END} vexpand>
                    <box visible={menu.there} class={menu.shown((on) => `lock-rise ${on ? "shown" : ""}`)} halign={Gtk.Align.END}>
                        <Sessions />
                    </box>
                    <BottomRow
                        center={(<Media />) as JSX.Element}
                        buttons={(tell) =>
                            (
                                <box visible={lock.session.get}>
                                    <ActionButton
                                        tell={tell}
                                        icon="switch_account"
                                        label="Switch session"
                                        active={menu.shown}
                                        run={() => {
                                            if (!menu.shown.peek()) lookForSessions()
                                            menu.set(!menu.shown.peek())
                                        }}
                                    />
                                </box>
                            ) as JSX.Element
                        }
                    />
                </box>
            </box>
        </window>
    ) as Gtk.Window
}

export default function LockBars() {
    perMonitor((monitor) => LockBar({ monitor }))
}
