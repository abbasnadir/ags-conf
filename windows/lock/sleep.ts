// Locks when the system asks for it, and before sleep.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { inhibit, release } from "../../shared/lib/logind"
import { canLock } from "../../shared/services/power/can-lock"
import { locked } from "../../shared/services/windows"
import { lockScreen } from "./lock"
import { hyprlockActive, previewActive, unlockHyprlock } from "./run"

// A "delay" inhibitor makes logind wait (up to InhibitDelayMaxSec) until the
// lock screen is up, so the desktop never flashes on resume.
let sleepInhibitFd = -1

function takeSleepInhibitor() {
    if (sleepInhibitFd < 0) sleepInhibitFd = inhibit("sleep", "Lock the screen before sleeping", "delay")
}

function releaseSleepInhibitor() {
    release(sleepInhibitFd)
    sleepInhibitFd = -1
}

export function watchLogind() {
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
                bus.signal_subscribe("org.freedesktop.login1", "org.freedesktop.login1.Session", "Unlock", path, null, Gio.DBusSignalFlags.NONE, () => unlockHyprlock())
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
            if (!canLock.peek() || (hyprlockActive() && locked.peek() && !previewActive())) return releaseSleepInhibitor()
            lockScreen({ fast: true })
            // give the compositor a moment to show the lock surface, then let sleep proceed
            const started = GLib.get_monotonic_time()
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
                if ((locked.peek() && !previewActive()) || GLib.get_monotonic_time() - started > 4_000_000) {
                    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => (releaseSleepInhibitor(), GLib.SOURCE_REMOVE))
                    return GLib.SOURCE_REMOVE
                }
                return GLib.SOURCE_CONTINUE
            })
        },
    )
}
