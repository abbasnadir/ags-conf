// The login screen. greetd checks the password and then starts the desktop.
import app from "ags/gtk4/app"
import { Gdk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createComputed, createState } from "gnim"
import { writeText } from "../../../shared/lib/util"
import { cover } from "./cover"
import { checking, Door, entries, refuse, session, setChecking, setMessage, wrongPassword } from "./state"
import { Desktop, findDesktops } from "../desktops"
import { findUsers, readLast, readNext, saveLast, User } from "./choices"
import { ask, Reply } from "./greetd"

const last = readLast()
const [user, setUser] = createState<User>({ id: "", name: "", face: "" })
const [desktop, setDesktop] = createState<Desktop | null>(null)
/** What PAM asks for, when it is something else than the password */
const [question, setQuestion] = createState("")
/** Whether greetd waits for an answer */
let asked = false

/** For system/login/start.sh, which goes back to the old login when nothing shows up. */
const mark = (name: string) => writeText(`${GLib.getenv("AGS_LOGIN_RUN")}/${name}`, "")

async function cancel() {
    asked = false
    setQuestion("")
    await ask({ type: "cancel_session" }).catch(() => null)
}

async function start() {
    const { command, desktopNames: names, id, type } = desktop.peek()!
    const reply = await ask({
        type: "start_session",
        cmd: command,
        env: [`XDG_SESSION_TYPE=${type}`, `XDG_CURRENT_DESKTOP=${names}`, `XDG_SESSION_DESKTOP=${names.split(":")[0]}`],
    })
    if (reply.type === "error") throw new Error(reply.description)
    saveLast({ user: user.peek().id, desktops: { ...last.desktops, [user.peek().id]: id } })
    mark("done")
    session.current?.unlock()
}

/** Goes on until greetd is satisfied, or asks something that only you know. */
async function follow(reply: Reply, password: string | null) {
    for (;;) {
        if (reply.type === "success") return start()
        if (reply.type === "error") {
            await cancel()
            return reply.error_type === "auth_error" ? wrongPassword() : refuse(reply.description)
        }
        const { auth_message_type: kind, auth_message: text } = reply
        if (kind === "info" || kind === "error") {
            setMessage(text)
            reply = await ask({ type: "post_auth_message_response" })
        } else if (password !== null) {
            reply = await ask({ type: "post_auth_message_response", response: password })
            password = null
        } else {
            asked = true
            setQuestion(text.replace(/:\s*$/, ""))
            setChecking(false)
            for (const e of entries) e.text = ""
            entries[0]?.grab_focus()
            return
        }
    }
}

async function enter(password: string) {
    if (checking.peek()) return
    setChecking(true)
    setMessage("")
    try {
        if (asked) {
            asked = false
            return await follow(await ask({ type: "post_auth_message_response", response: password }), null)
        }
        await follow(await ask({ type: "create_session", username: user.peek().id }), password)
    } catch (e) {
        console.error("login failed:", e)
        await cancel()
        refuse(e instanceof Error ? e.message : String(e))
    }
}

const step = <T>(list: T[], current: T, by: number) => list[(list.indexOf(current) + by + list.length) % list.length]

export async function showLogin() {
    const users = await findUsers()
    const desktops = findDesktops()
    if (!users.length || !desktops.length) throw new Error(users.length ? "no desktop to start" : "nobody can log in")

    const choose = (next: User) => {
        setUser(next)
        setDesktop(desktops.find((d) => d.id === last.desktops?.[next.id]) ?? desktops[0])
        setMessage("")
        if (asked) cancel()
    }
    const wanted = readNext()
    choose(users.find((u) => u.id === (wanted.user ?? last.user)) ?? users[0])
    const next = desktops.find((d) => d.id === wanted.desktop)
    if (next) setDesktop(next)

    const door: Door = {
        enter,
        prompt: question((q) => q || "Password"),
        name: user((u) => u.name),
        face: user((u) => u.face),
        switchUser: users.length > 1 ? (by) => !checking.peek() && choose(step(users, user.peek(), by)) : undefined,
        session:
            desktops.length > 1
                ? { label: createComputed(() => desktop()?.name ?? ""), next: () => setDesktop(step(desktops, desktop.peek()!, 1)) }
                : undefined,
    }
    cover(
        door,
        () => mark("shown"),
        () => {
            // Hyprland has to know that it's unlocked before this is gone, or it shows an error.
            Gdk.Display.get_default()?.sync()
            app.quit()
        },
    )
}
