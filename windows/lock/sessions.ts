// Going from the lock screen to somebody else, or to another desktop. This session stays locked meanwhile.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { LOGIND } from "../../shared/lib/logind"

export type OtherSession = { id: string; user: string; desktop: string }

const [NAME, PATH, MANAGER] = LOGIND
const SEAT = GLib.getenv("XDG_SEAT") || "seat0"

function call(name: string, path: string, iface: string, method: string, args: GLib.Variant | null = null): Promise<unknown[]> {
    return new Promise((resolve, reject) =>
        Gio.DBus.system.call(name, path, iface, method, args, null, Gio.DBusCallFlags.NO_AUTO_START, 5000, null, (bus, res) => {
            try {
                resolve(bus!.call_finish(res).recursiveUnpack() as unknown[])
            } catch (e) {
                reject(e)
            }
        }),
    )
}

const properties = async (name: string, path: string, iface: string) =>
    (await call(name, path, "org.freedesktop.DBus.Properties", "GetAll", new GLib.Variant("(s)", [iface])))[0] as Record<string, unknown>

const worked = (promise: Promise<unknown>) =>
    promise.then(
        () => true,
        (e) => (console.error("switching the session:", e), false),
    )

/** Who else is logged in at this screen */
export async function otherSessions(): Promise<OtherSession[]> {
    try {
        const [list] = (await call(NAME, PATH, MANAGER, "ListSessions")) as [[string, number, string, string, string][]]
        const here = list.filter(([, , , seat]) => seat === SEAT)
        const all = await Promise.all(here.map(async ([id, , user, , path]) => ({ id, user, ...(await properties(NAME, path, `${NAME}.Session`)) }) as Record<string, unknown>))
        return all
            .filter((s) => s.Class === "user" && !s.Active)
            .map((s) => ({ id: String(s.id), user: String(s.user), desktop: String(s.Desktop || (s.Type === "tty" ? "Terminal" : "")) }))
    } catch (e) {
        console.error("other sessions:", e)
        return []
    }
}

export const goToSession = (id: string) => worked(call(NAME, PATH, MANAGER, "ActivateSession", new GLib.Variant("(s)", [id])))

// LightDM and SDDM can show their login screen while others stay logged in. greetd can't.
const DISPLAY_MANAGER = "org.freedesktop.DisplayManager"
const seatPath = GLib.getenv("XDG_SEAT_PATH") || "/org/freedesktop/DisplayManager/Seat0"

export const canSwitchUser = () =>
    properties(DISPLAY_MANAGER, seatPath, `${DISPLAY_MANAGER}.Seat`).then(
        (p) => p.CanSwitch === true,
        () => false,
    )
export const switchUser = () => worked(call(DISPLAY_MANAGER, seatPath, `${DISPLAY_MANAGER}.Seat`, "SwitchToGreeter"))
