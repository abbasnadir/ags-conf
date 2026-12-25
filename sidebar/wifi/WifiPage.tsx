// List of networks, joining them and their passwords.
import { Gtk } from "ags/gtk4"
import { Accessor, createState, createComputed, With, For } from "gnim"
import { runTool } from "../../shared/lib/tools"
import {
    AccessPoint,
    disconnectWifi,
    keyOf,
    networkKey,
    networkState,
    scan,
    scanning,
    setWifiEnabled,
    strengthIcon,
} from "../../shared/services/devices/network"
import {
    asksPassword,
    connectHidden,
    connectTo,
    needsPassword,
    savedNetworks,
} from "../../shared/services/devices/wifi"
import { closePopup } from "../../shared/services/popups"
import { Icon } from "../../shared/ui/Icon"
import { PageHeader } from "../PageHeader"

/** Joins a network that doesn't show its name. */
function HiddenNetwork({ ssid }: { ssid: Accessor<string> }) {
    const [message, setMessage] = createState("")
    let entry: Gtk.PasswordEntry
    const connect = async () => {
        setMessage("Connecting…")
        setMessage((await connectHidden(ssid.peek().trim(), entry.text)) || "Connected")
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

function Network({ ap }: { ap: AccessPoint }) {
    const [expanded, setExpanded] = createState(false)
    const [error, setError] = createState("")
    const [busy, setBusy] = createState(false)
    const active = networkState((n) => n.connected && !!n.active && keyOf(n.active) === keyOf(ap))
    const strength = networkState((n) => n.accessPoints.find((a) => keyOf(a) === keyOf(ap))?.strength ?? ap.strength)
    let entry: Gtk.PasswordEntry | null = null

    const known = () => savedNetworks().has(keyOf(ap))
    /** Has the name of a saved network, but not its password */
    const suspicious = () => !ap.secured && !known() && savedNetworks().has(networkKey(ap.ssid, true))

    const connect = async (password = "") => {
        setBusy(true)
        setError("")
        const failed = await connectTo(ap, password)
        setError(failed)
        setExpanded(failed !== "")
        setBusy(false)
    }

    const onClick = () => {
        if (active.peek()) return
        if (asksPassword(ap)) setExpanded(!expanded.peek())
        else connect()
    }

    return (
        <box class={active((a) => `list-item ap ${a ? "active" : ""}`)} orientation={Gtk.Orientation.VERTICAL}>
            <button class="list-row" onClicked={onClick}>
                <box spacing={12}>
                    <Icon name={strength(strengthIcon)} size={20} />
                    <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                        <label class="list-title" label={ap.ssid} halign={Gtk.Align.START} ellipsize={3} />
                        <label
                            class="list-subtitle"
                            halign={Gtk.Align.START}
                            label={createComputed(() =>
                                busy()
                                    ? "Connecting…"
                                    : active()
                                      ? "Connected"
                                      : ap.secured
                                        ? known()
                                            ? "Saved"
                                            : "Secured"
                                        : suspicious()
                                          ? "Open, not the network you saved"
                                          : "Open",
                            )}
                        />
                    </box>
                    {ap.secured && <Icon name="lock" size={16} class="dim" />}
                    <box visible={active}>
                        <button
                            class="pill-button"
                            onClicked={disconnectWifi}
                        >
                            <label label="Disconnect" />
                        </button>
                    </box>
                </box>
            </button>
            <revealer revealChild={expanded} transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN}>
                <box class="ap-password" orientation={Gtk.Orientation.VERTICAL} spacing={6}>
                    <box spacing={6} visible={needsPassword(ap)}>
                        <Gtk.PasswordEntry
                            hexpand
                            showPeekIcon
                            placeholderText="Password"
                            $={(self) => {
                                entry = self
                                self.connect("activate", () => connect(self.text))
                            }}
                        />
                        <button class="pill-button primary" sensitive={busy((b) => !b)} onClicked={() => connect(entry?.text ?? "")}>
                            <label label="Connect" />
                        </button>
                    </box>
                    <label class="error-text" label={error} visible={error((e) => e !== "")} wrap xalign={0} />
                </box>
            </revealer>
        </box>
    )
}

export default function WifiPage({ onBack }: { onBack: () => void }) {
    const [query, setQuery] = createState("")
    const matches = (ssid: string) => ssid.toLowerCase().includes(query().trim().toLowerCase())

    return (
        <box class="sidebar-page" orientation={Gtk.Orientation.VERTICAL} spacing={8}>
            <box vexpand>
                <With value={networkState((n) => n.wifi)}>
                    {(hasWifi: boolean) =>
                        hasWifi ? (
                            <box orientation={Gtk.Orientation.VERTICAL} spacing={8} hexpand>
                                <PageHeader title="Wi-Fi" onBack={onBack}>
                                    <button
                                        class={scanning((s) => `icon-button ${s ? "spinning" : ""}`)}
                                        tooltipText="Scan"
                                        onClicked={scan}
                                    >
                                        <Icon name="refresh" size={20} />
                                    </button>
                                    <switch
                                        valign={Gtk.Align.CENTER}
                                        active={networkState((n) => n.enabled)}
                                        onNotifyActive={(self) => {
                                            if (self.active !== networkState.peek().enabled) setWifiEnabled(self.active)
                                        }}
                                    />
                                </PageHeader>
                                <box class="search-field" spacing={8}>
                                    <Icon name="search" size={18} class="dim" />
                                    <entry
                                        hexpand
                                        placeholderText="Search networks"
                                        $={(self) => {
                                            // start fresh the next time
                                            self.connect("unmap", () => (self.text = ""))
                                        }}
                                        onNotifyText={(self) => setQuery(self.text)}
                                    />
                                </box>
                                <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                                    <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                                        <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                                        <For
                                            each={createComputed(() => {
                                                const { accessPoints, active } = networkState()
                                                const current = active && keyOf(active)
                                                return accessPoints
                                                    .filter((ap) => matches(ap.ssid))
                                                    .sort((a, b) =>
                                                        keyOf(a) === current ? -1 : keyOf(b) === current ? 1 : b.strength - a.strength,
                                                    )
                                            })}
                                            id={keyOf}
                                        >
                                            {(ap: AccessPoint) => <Network ap={ap} />}
                                        </For>
                                        </box>
                                        <box
                                            visible={createComputed(
                                                () =>
                                                    query().trim() !== "" &&
                                                    !networkState().accessPoints.some((ap) => matches(ap.ssid)),
                                            )}
                                        >
                                            <HiddenNetwork ssid={query} />
                                        </box>
                                    </box>
                                </scrolledwindow>
                            </box>
                        ) : (
                            <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                                <PageHeader title="Wi-Fi" onBack={onBack} />
                                <label class="dim" label="No Wi-Fi adapter" vexpand />
                            </box>
                        )
                    }
                </With>
            </box>
            <button
                class="pill-button wide"
                onClicked={() => {
                    closePopup("sidebar")
                    runTool("terminal", { cmd: "nmtui" })
                }}
            >
                <box spacing={6} halign={Gtk.Align.CENTER}>
                    <Icon name="settings" size={16} />
                    <label label="Advanced network settings" />
                </box>
            </button>
        </box>
    )
}
