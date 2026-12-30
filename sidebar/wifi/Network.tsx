// One network in the list: joining it and asking for its password.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState } from "gnim"
import { visible } from "../../shared/lib/questions"
import { connections, Failure } from "../../shared/services/devices/connections"
import { AccessPoint, disconnectWifi, keyOf, networkKey, networkState, strengthIcon } from "../../shared/services/devices/network"
import { openPortal } from "../../shared/services/devices/portal"
import {
    asksPassword,
    connectHidden,
    connectTo,
    Login,
    LoginMethod,
    needsPassword,
    needsUser,
    savedNetworks,
} from "../../shared/services/devices/wifi"
import { closePopup } from "../../shared/services/popups"
import { Icon } from "../../shared/ui/Icon"
import { openView } from "./view"

/** Asks for the password, and for a user name in schools and companies. */
function LoginForm({ user, busy, onLogin }: { user: boolean; busy: Accessor<boolean>; onLogin: (login: Login) => void }) {
    const [method, setMethod] = createState<LoginMethod>("peap")
    let name: Gtk.Entry | null = null
    let server: Gtk.Entry | null = null
    let password: Gtk.PasswordEntry
    const submit = () =>
        !busy.peek() &&
        onLogin({ password: password.text, user: name?.text.trim(), method: method.peek(), server: server?.text.trim() })
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={6}>
            {user && (
                <entry
                    placeholderText="User name, often your e-mail address"
                    $={(self) => (name = self)}
                    onActivate={() => password.grab_focus()}
                />
            )}
            <box spacing={6}>
                <Gtk.PasswordEntry
                    hexpand
                    showPeekIcon
                    placeholderText="Password"
                    $={(self) => {
                        password = self
                        self.connect("activate", submit)
                    }}
                />
                <button class="pill-button primary" sensitive={busy((b) => !b)} onClicked={submit}>
                    <label label="Connect" />
                </button>
            </box>
            {user && <entry placeholderText="Server, e.g. radius.school.edu" $={(self) => (server = self)} onActivate={submit} />}
            {user && (
                <box spacing={6}>
                    <label class="list-subtitle" label="Method" hexpand xalign={0} tooltipText="Try the other one when your login doesn't work" />
                    {(["peap", "ttls"] as const).map((id) => (
                        <button class={method((m) => `chip ${m === id ? "active" : ""}`)} onClicked={() => setMethod(id)}>
                            <label label={id.toUpperCase()} />
                        </button>
                    ))}
                </box>
            )}
            {user && (
                <label
                    class="list-subtitle"
                    label="Anyone can set up a network with this name to get your password. Your PC notices that when it knows the server, which your school or company can tell you. Without it, only log in where you expect this network."
                    wrap
                    xalign={0}
                />
            )}
        </box>
    )
}

/** Joins a network that doesn't show its name. */
export function HiddenNetwork({ ssid }: { ssid: Accessor<string> }) {
    const [message, setMessage] = createState("")
    let entry: Gtk.PasswordEntry
    const connect = async () => {
        setMessage("Connecting…")
        setMessage((await connectHidden(ssid.peek().trim(), entry.text))?.message ?? "Connected")
    }
    return (
        <box class="list-item" orientation={Gtk.Orientation.VERTICAL} spacing={6}>
            <label class="list-title" label={ssid((s) => `Hidden network “${s.trim()}”`)} halign={Gtk.Align.START} ellipsize={3} />
            <box spacing={6}>
                <Gtk.PasswordEntry
                    hexpand
                    showPeekIcon
                    placeholderText="Password, if it has one"
                    $={(self) => {
                        entry = self
                        self.connect("activate", connect)
                    }}
                />
                <button class="pill-button primary" onClicked={connect}>
                    <label label="Connect" />
                </button>
            </box>
            <label class="list-subtitle" label={message} visible={message((m) => m !== "")} wrap xalign={0} />
        </box>
    )
}

export function Network({ ap }: { ap: AccessPoint }) {
    const [expanded, setExpanded] = createState(false)
    const [error, setError] = createState("")
    const [busy, setBusy] = createState(false)
    const active = networkState((n) => n.connected && !!n.active && keyOf(n.active) === keyOf(ap))
    const strength = networkState((n) => n.accessPoints.find((a) => keyOf(a) === keyOf(ap))?.strength ?? ap.strength)
    // Looked up again whenever a connection is added, changed or removed
    const saved = connections(() => savedNetworks().get(keyOf(ap))?.get_uuid() ?? "")
    /** Has the name of a saved network, but not its password */
    const suspicious = () => !ap.secured && !saved() && savedNetworks().has(networkKey(ap.ssid, true))

    const connect = async (login?: Login) => {
        setBusy(true)
        setError("")
        const failed: Failure | null = await connectTo(ap, login)
        setError(failed?.message ?? "")
        setExpanded(failed !== null)
        setBusy(false)
    }

    const onClick = () => {
        if (busy.peek()) return
        if (active.peek()) return openView(saved.peek())
        if (asksPassword(ap)) setExpanded(!expanded.peek())
        else connect()
    }

    const status = createComputed(() => {
        if (busy()) return "Connecting…"
        if (active()) {
            const { internet } = networkState()
            return internet === "portal" ? "You have to sign in" : internet === "limited" ? "Connected, no internet" : "Connected"
        }
        if (saved()) return "Saved"
        if (ap.secured) return needsUser(ap) ? "Secured, with a user name" : "Secured"
        return suspicious() ? "Open, not the network you saved" : "Open"
    })
    const signIn = createComputed(() => active() && ["portal", "limited"].includes(networkState().internet))

    return (
        <box class={active((a) => `list-item ap ${a ? "active" : ""}`)} orientation={Gtk.Orientation.VERTICAL}>
            <box spacing={4}>
                <button class="list-row" onClicked={onClick} hexpand>
                    <box spacing={12}>
                        <Icon name={strength(strengthIcon)} size={20} />
                        <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                            <label class="list-title" label={visible(ap.ssid)} halign={Gtk.Align.START} ellipsize={3} />
                            <label class="list-subtitle" halign={Gtk.Align.START} label={status} ellipsize={3} />
                        </box>
                        {ap.secured && <Icon name="lock" size={16} class="dim" />}
                    </box>
                </button>
                <button class="pill-button primary" visible={signIn} valign={Gtk.Align.CENTER} onClicked={() => (closePopup("sidebar"), openPortal())}>
                    <label label="Sign in" />
                </button>
                <button
                    class="pill-button"
                    visible={createComputed(() => active() && !signIn())}
                    valign={Gtk.Align.CENTER}
                    onClicked={disconnectWifi}
                >
                    <label label="Disconnect" />
                </button>
                <button
                    class="icon-button small"
                    visible={saved((id) => id !== "")}
                    valign={Gtk.Align.CENTER}
                    tooltipText="Password, address, forget"
                    onClicked={() => openView(saved.peek())}
                >
                    <Icon name="settings" size={18} />
                </button>
            </box>
            <revealer revealChild={expanded} transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN}>
                <box class="ap-password" orientation={Gtk.Orientation.VERTICAL} spacing={6}>
                    {needsPassword(ap) && <LoginForm user={needsUser(ap)} busy={busy} onLogin={connect} />}
                    <label class="error-text" label={error} visible={error((e) => e !== "")} wrap xalign={0} />
                </box>
            </revealer>
        </box>
    )
}
