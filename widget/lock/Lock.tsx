// AGS-drawn lock screen using ext-session-lock (gtk4-layer-shell's Gtk4SessionLock) and
// PAM via AstalAuth (service "astal-auth"). Also locks before suspend and on
// `loginctl lock-session`.
import { Gtk, Gdk } from "ags/gtk4"
import Gtk4SessionLock from "gi://Gtk4SessionLock"
import GLib from "gi://GLib"
import AstalAuth from "gi://AstalAuth"
import AstalMpris from "gi://AstalMpris"
import Gio from "gi://Gio"
import { createState, onCleanup, With, createBinding, createRoot } from "gnim"
import { isPicture, pictureStyle } from "../../shared/lib/image"
import { inhibit, release } from "../../shared/lib/logind"
import { exists, writeText } from "../../shared/lib/util"
import { activePlayer } from "../../shared/services/desktop/media"
import { notify } from "../../shared/services/desktop/notifications"
import { batteryIcon, batteryPercent, batteryPresent } from "../../shared/services/devices/battery"
import { btIcon } from "../../shared/services/devices/bluetooth"
import { networkIcon } from "../../shared/services/devices/network"
import { closeAllPopups } from "../../shared/services/popups"
import { powerAction } from "../../shared/services/power/actions"
import { locked, registerWindow, setLocked } from "../../shared/services/windows"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"

const [checking, setChecking] = createState(false)
const [message, setMessage] = createState("")
const [failCount, setFailCount] = createState(0)

/** The lock that is up right now */
const session: { current: Gtk4SessionLock.Instance | null } = { current: null }
const disposers: (() => void)[] = []
const entries: Gtk.PasswordEntry[] = []

function realName() {
    const name = GLib.get_real_name()
    return name && name !== "Unknown" ? name : GLib.get_user_name()
}

const FACE = `${GLib.get_home_dir()}/.face`

/** Rules for checking the password. Astal's own aren't installed everywhere, and without any it is always wrong. */
const pamService = ["astal-auth", "hyprlock", "swaylock", "gtklock", "login"].find((name) =>
    ["/etc/pam.d", "/usr/lib/pam.d", "/usr/etc/pam.d", "/usr/share/pam.d"].some((dir) => exists(`${dir}/${name}`)),
)

/** Kept here so it isn't cleaned up while it checks */
let pam: AstalAuth.Pam | null = null

function checkPassword(password: string, done: (ok: boolean) => void) {
    if (pamService === "astal-auth") {
        AstalAuth.Pam.authenticate(password, (_, res) => {
            try {
                done(AstalAuth.Pam.authenticate_finish(res) === 0)
            } catch {
                done(false)
            }
        })
        return
    }
    const check = new AstalAuth.Pam({ service: pamService })
    pam = check
    check.connect("auth-prompt-hidden", () => check.supply_secret(password))
    check.connect("auth-prompt-visible", () => check.supply_secret(password))
    check.connect("auth-info", () => check.supply_secret(null))
    check.connect("auth-error", () => check.supply_secret(null))
    check.connect("success", () => done(true))
    check.connect("fail", () => done(false))
    if (!check.start_authenticate()) done(false)
}

function authenticate(password: string) {
    if (checking.peek()) return
    setChecking(true)
    setMessage("")
    checkPassword(password, (ok) => {
        setChecking(false)
        if (ok) {
            setFailCount(0)
            session.current?.unlock()
        } else {
            setFailCount(failCount.peek() + 1)
            setMessage(failCount.peek() >= 3 ? "Wrong password — Caps Lock?" : "Wrong password")
            for (const e of entries) {
                e.text = ""
                e.grab_focus()
                e.add_css_class("shake")
                GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => (e.remove_css_class("shake"), GLib.SOURCE_REMOVE))
            }
        }
    })
}

function Clock() {
    const [now, setNow] = createState(GLib.DateTime.new_now_local())
    const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => (setNow(GLib.DateTime.new_now_local()), GLib.SOURCE_CONTINUE))
    onCleanup(() => GLib.source_remove(id))
    return (
        <box orientation={Gtk.Orientation.VERTICAL} halign={Gtk.Align.CENTER}>
            <label class="lock-time" label={now((t) => t.format("%H:%M")!)} />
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

function LockWindow() {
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

// Marks that the screen is locked, so a restart after a crash locks it again.
const LOCK_FLAG = `${GLib.get_user_runtime_dir()}/ags-shell.locked`

export function restoreLock() {
    if (exists(LOCK_FLAG)) lockScreen()
}

function cleanup() {
    GLib.unlink(LOCK_FLAG)
    for (const d of disposers.splice(0)) d()
    entries.length = 0
    setMessage("")
    setLocked(false)
    session.current = null
}

function lockScreen() {
    if (session.current) return
    if (!Gtk4SessionLock.is_supported()) {
        console.error("ext-session-lock is not supported by the compositor")
        return
    }
    if (!pamService) {
        notify("The screen can't be locked", "No PAM service was found, so no password would be accepted. See the README.")
        return
    }
    closeAllPopups()

    const inst = Gtk4SessionLock.Instance.new()
    session.current = inst

    inst.connect("monitor", (_, monitor: Gdk.Monitor) => {
        const win = createRoot((dispose) => {
            let disposed = false
            const once = () => {
                if (disposed) return
                disposed = true
                dispose()
            }
            disposers.push(once)
            const win = LockWindow()
            win.connect("destroy", once)
            return win
        })
        inst.assign_window_to_monitor(win, monitor)
        win.present()
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            entries[0]?.grab_focus()
            return GLib.SOURCE_REMOVE
        })
    })
    inst.connect("locked", () => {
        setLocked(true)
        writeText(LOCK_FLAG, "")
    })
    inst.connect("unlocked", cleanup)
    inst.connect("failed", () => {
        console.error("failed to acquire the session lock")
        cleanup()
    })
    inst.lock()
}

// --- logind integration: lock on `loginctl lock-session` and before sleep -------------
// A "delay" inhibitor makes logind wait (up to InhibitDelayMaxSec) until we've drawn the
// lock screen, so the desktop never flashes on resume.
let sleepInhibitFd = -1

function takeSleepInhibitor() {
    if (sleepInhibitFd < 0) sleepInhibitFd = inhibit("sleep", "Lock the screen before sleeping", "delay")
}

function releaseSleepInhibitor() {
    release(sleepInhibitFd)
    sleepInhibitFd = -1
}

function watchLogind() {
    const bus = Gio.DBus.system
    takeSleepInhibitor()
    bus.call(
        "org.freedesktop.login1",
        "/org/freedesktop/login1",
        "org.freedesktop.login1.Manager",
        "GetSessionByPID",
        new GLib.Variant("(u)", [new Gio.Credentials().get_unix_pid()]),
        new GLib.VariantType("(o)"),
        Gio.DBusCallFlags.NONE,
        -1,
        null,
        (_, res) => {
            try {
                const [path] = bus.call_finish(res).deepUnpack() as [string]
                bus.signal_subscribe("org.freedesktop.login1", "org.freedesktop.login1.Session", "Lock", path, null, Gio.DBusSignalFlags.NONE, () => lockScreen())
                bus.signal_subscribe("org.freedesktop.login1", "org.freedesktop.login1.Session", "Unlock", path, null, Gio.DBusSignalFlags.NONE, () => session.current?.unlock())
            } catch (e) {
                console.error("logind session lookup failed, listening on all sessions:", e)
                bus.signal_subscribe("org.freedesktop.login1", "org.freedesktop.login1.Session", "Lock", null, null, Gio.DBusSignalFlags.NONE, () => lockScreen())
            }
        },
    )
    bus.signal_subscribe(
        "org.freedesktop.login1",
        "org.freedesktop.login1.Manager",
        "PrepareForSleep",
        "/org/freedesktop/login1",
        null,
        Gio.DBusSignalFlags.NONE,
        (_c, _s, _p, _i, _sig, params) => {
            const [sleeping] = params.deepUnpack() as [boolean]
            if (!sleeping) return takeSleepInhibitor()
            if (session.current && locked.peek()) return releaseSleepInhibitor()
            lockScreen()
            // give the compositor a moment to show the lock surface, then let sleep proceed
            const started = GLib.get_monotonic_time()
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
                if (locked.peek() || GLib.get_monotonic_time() - started > 2_000_000) {
                    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => (releaseSleepInhibitor(), GLib.SOURCE_REMOVE))
                    return GLib.SOURCE_REMOVE
                }
                return GLib.SOURCE_CONTINUE
            })
        },
    )
}

registerWindow({ lock: lockScreen })
watchLogind()
