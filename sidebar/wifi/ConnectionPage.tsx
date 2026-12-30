// Settings of one saved connection: password, connecting by itself, address and DNS, forgetting it.
import { Gtk } from "ags/gtk4"
import { createComputed, createState } from "gnim"
import {
    connections,
    connectSaved,
    disconnectSaved,
    forget,
    savedPassword,
    savedServer,
    savedUser,
    setAddresses,
    setAuto,
    setLogin,
} from "../../shared/services/devices/connections"
import { Icon } from "../../shared/ui/Icon"
import { PageHeader } from "../PageHeader"
import { closeView } from "./view"

function Fact({ name, value }: { name: string; value: string }) {
    return (
        <box spacing={12} visible={value !== ""}>
            <label class="list-subtitle" label={name} xalign={0} widthChars={9} />
            <label class="list-subtitle" label={value} selectable hexpand xalign={0} ellipsize={3} />
        </box>
    )
}

export function ConnectionPage({ uuid }: { uuid: string }) {
    const first = connections.peek().find((c) => c.uuid === uuid)
    if (!first) return <PageHeader title="Not saved any more" onBack={closeView} />

    const state = connections((all) => all.find((c) => c.uuid === uuid)?.state ?? "off")
    const auto = connections((all) => all.find((c) => c.uuid === uuid)?.auto ?? false)
    const [busy, setBusy] = createState(false)
    const [message, setMessage] = createState<{ text: string; bad: boolean }>({ text: "", bad: false })
    const [asking, setAsking] = createState(false)
    const [automatic, setAutomatic] = createState(first.address === "")

    const oldServer = savedServer(uuid)
    let user: Gtk.Entry | null = null
    let server: Gtk.Entry | null = null
    let password: Gtk.PasswordEntry | null = null
    let address: Gtk.Entry
    let gateway: Gtk.Entry
    let dns: Gtk.Entry

    /** Runs a change and shows how it went. */
    const attempt = async (change: () => Promise<string>, done: string) => {
        if (busy.peek()) return
        setBusy(true)
        setMessage({ text: "One moment…", bad: false })
        const problem = await change()
        setMessage(problem ? { text: problem, bad: true } : { text: done, bad: false })
        setBusy(false)
    }
    const problemOf = (failed: { message: string } | null) => failed?.message ?? ""

    const saveLogin = () => attempt(() => setLogin(uuid, user?.text.trim() ?? "", password!.text, server?.text.trim() ?? null), "Saved. The shell uses it the next time you connect.")
    const saveAddress = () =>
        attempt(
            async () => {
                const own = !automatic.peek()
                if (own && !address.text.trim()) return "Enter an address, or switch on the automatic one"
                const servers = dns.text.split(/[\s,]+/).filter(Boolean)
                return setAddresses(uuid, own ? address.text.trim() : "", own ? gateway.text.trim() : "", servers)
            },
            "Saved",
        )

    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8} hexpand>
            <PageHeader title={first.name} onBack={closeView} />
            <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={10}>
                    <box class="list-item" orientation={Gtk.Orientation.VERTICAL} spacing={8}>
                        <box spacing={6}>
                            <label
                                class="list-title"
                                label={state((s) => (s === "on" ? "Connected" : s === "connecting" ? "Connecting…" : "Not connected"))}
                                hexpand
                                xalign={0}
                            />
                            <button
                                class={state((s) => `pill-button ${s === "off" ? "primary" : ""}`)}
                                sensitive={busy((b) => !b)}
                                onClicked={() =>
                                    state.peek() === "off"
                                        ? attempt(() => connectSaved(uuid).then(problemOf), "Connected")
                                        : attempt(() => disconnectSaved(uuid).then(problemOf), "Disconnected")
                                }
                            >
                                <label label={state((s) => (s === "off" ? "Connect" : "Disconnect"))} />
                            </button>
                        </box>
                        {first.now && <Fact name="Address" value={first.now.address} />}
                        {first.now && <Fact name="Gateway" value={first.now.gateway} />}
                        {first.now && <Fact name="DNS" value={first.now.dns.join(", ")} />}
                        <label
                            class={message((m) => (m.bad ? "error-text" : "list-subtitle"))}
                            label={message((m) => m.text)}
                            visible={message((m) => m.text !== "")}
                            wrap
                            xalign={0}
                        />
                    </box>

                    <box class="list-item" spacing={12}>
                        <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                            <label class="list-title" label="Connect by itself" halign={Gtk.Align.START} />
                            <label
                                class="list-subtitle"
                                label={first.kind === "wifi" ? "Whenever it's in reach" : first.kind === "cable" ? "When you plug it in" : "After logging in"}
                                halign={Gtk.Align.START}
                            />
                        </box>
                        <switch
                            valign={Gtk.Align.CENTER}
                            active={auto}
                            onNotifyActive={(self) => {
                                if (self.active !== auto.peek()) attempt(() => setAuto(uuid, self.active).then(problemOf), "Saved")
                            }}
                        />
                    </box>

                    {first.login !== "none" && (
                        <box class="list-item" orientation={Gtk.Orientation.VERTICAL} spacing={6}>
                            <label class="list-title" label={first.login === "user" ? "Login" : "Password"} halign={Gtk.Align.START} />
                            {first.login === "user" && (
                                <entry placeholderText="User name" text={savedUser(uuid)} $={(self) => (user = self)} />
                            )}
                            {oldServer !== null && (
                                <entry
                                    placeholderText="Server, e.g. radius.school.edu"
                                    tooltipText="Enter the server to protect your login from fake networks."
                                    text={oldServer}
                                    $={(self) => (server = self)}
                                />
                            )}
                            <box spacing={6}>
                                <Gtk.PasswordEntry
                                    hexpand
                                    showPeekIcon
                                    placeholderText="Password"
                                    $={(self) => {
                                        password = self
                                        savedPassword(uuid).then((text) => self.text === "" && (self.text = text))
                                        self.connect("activate", saveLogin)
                                    }}
                                />
                                <button class="pill-button" sensitive={busy((b) => !b)} onClicked={saveLogin}>
                                    <label label="Save" />
                                </button>
                            </box>
                        </box>
                    )}

                    <box class="list-item" orientation={Gtk.Orientation.VERTICAL} spacing={6}>
                        <box spacing={12}>
                            <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                                <label class="list-title" label="Automatic address" halign={Gtk.Align.START} />
                                <label class="list-subtitle" label="Keep this on unless your network needs a fixed address." halign={Gtk.Align.START} />
                            </box>
                            <switch
                                valign={Gtk.Align.CENTER}
                                active={automatic}
                                onNotifyActive={(self) => setAutomatic(self.active)}
                            />
                        </box>
                        <box orientation={Gtk.Orientation.VERTICAL} spacing={6} visible={automatic((a) => !a)}>
                            <entry
                                placeholderText="Address, e.g. 192.168.1.20/24"
                                text={first.address || first.now?.address || ""}
                                $={(self) => (address = self)}
                            />
                            <entry
                                placeholderText="Gateway, e.g. 192.168.1.1"
                                text={first.gateway || first.now?.gateway || ""}
                                $={(self) => (gateway = self)}
                            />
                        </box>
                        <box spacing={6}>
                            <entry
                                hexpand
                                placeholderText="DNS: automatic, or e.g. 1.1.1.1"
                                text={first.dns.join(", ")}
                                $={(self) => (dns = self)}
                                onActivate={saveAddress}
                            />
                            <button class="pill-button" sensitive={busy((b) => !b)} onClicked={saveAddress}>
                                <label label="Save" />
                            </button>
                        </box>
                    </box>

                    <button
                        class="pill-button danger"
                        halign={Gtk.Align.START}
                        sensitive={busy((b) => !b)}
                        onClicked={() => {
                            // The first click asks.
                            if (!asking.peek()) return setAsking(true)
                            attempt(async () => {
                                const failed = await forget(uuid)
                                if (!failed) closeView()
                                return problemOf(failed)
                            }, "")
                        }}
                    >
                        <box spacing={6}>
                            <Icon name="delete" size={16} />
                            <label
                                label={createComputed(() =>
                                    asking() ? "Click again to remove it" : first.kind === "wifi" ? "Forget this network" : "Remove",
                                )}
                            />
                        </box>
                    </button>
                </box>
            </scrolledwindow>
        </box>
    )
}
