// Checks the password with PAM.
import AstalAuth from "gi://AstalAuth"
import GLib from "gi://GLib"
import { exists } from "../../shared/lib/util"
import { checking, entries, failCount, session, setChecking, setFailCount, setMessage } from "./state"

/** Rules for checking the password. Astal's own aren't installed everywhere, and without any it is always wrong. */
export const pamService = ["astal-auth", "hyprlock", "swaylock", "gtklock", "login"].find((name) =>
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

export function authenticate(password: string) {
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
