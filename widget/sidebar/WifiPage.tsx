import { Gtk } from "ags/gtk4"
import AstalNetwork from "gi://AstalNetwork"
import NM from "gi://NM"
import { execAsync } from "ags/process"
import { Accessor, For, With, createBinding, createComputed, createState } from "gnim"
import { Icon } from "../../lib/icons"
import { launch } from "../../lib/util"
import { closePopup } from "../../lib/popup"
import { network } from "../../services/status"
import { PageHeader } from "./common"
import { runTool } from "../../lib/tools"

function strengthIcon(s: number) {
    if (s > 75) return "signal_wifi_4_bar"
    if (s > 50) return "network_wifi_3_bar"
    if (s > 25) return "network_wifi_2_bar"
    return "network_wifi_1_bar"
}

/**
 * SSIDs with a saved connection. Don't use ap.get_connections() here: its introspection
 * data makes gjs free connections libnm still owns, which crashes the shell after a few scans.
 */
function savedSsids() {
    const ssids = new Set<string>()
    for (const c of network.client.get_connections()) {
        const ssid = c.get_setting_wireless()?.get_ssid()
        const text = ssid && NM.utils_ssid_to_utf8(ssid.toArray())
        if (text) ssids.add(text)
    }
    return ssids
}

/** Joins a network that doesn't show its name. */
function HiddenNetwork({ ssid }: { ssid: Accessor<string> }) {
    const [message, setMessage] = createState("")
    let entry: Gtk.PasswordEntry
    const connect = async () => {
        setMessage("Connecting…")
        try {
            await execAsync([
                "nmcli", "--wait", "30", "device", "wifi", "connect", ssid.peek().trim(),
                ...(entry.text ? ["password", entry.text] : []),
                "hidden", "yes",
            ])
            setMessage("Connected")
        } catch (e) {
            setMessage(String(e).replace(/^.*?:\s*/, "") || "Could not connect")
        }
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

function AccessPoint({ ap, wifi }: { ap: AstalNetwork.AccessPoint; wifi: AstalNetwork.Wifi }) {
    const [expanded, setExpanded] = createState(false)
    const [error, setError] = createState("")
    const [busy, setBusy] = createState(false)
    const active = createBinding(wifi, "activeAccessPoint")((a) => a?.ssid === ap.ssid)
    const ssid = ap.ssid ?? ""
    let entry: Gtk.PasswordEntry | null = null

    // Saved networks don't need the password again.
    const known = () => savedSsids().has(ssid)

    const connect = async (password: string | null) => {
        setBusy(true)
        setError("")
        try {
            // nmcli waits for the result (so a wrong password is reported) and handles open networks.
            await execAsync([
                "nmcli", "--wait", "30", "device", "wifi", "connect", ssid,
                ...(password ? ["password", password] : []),
            ])
            setExpanded(false)
        } catch (e) {
            setError(String(e).replace(/^.*?:\s*/, "") || "Could not connect")
            setExpanded(true)
        } finally {
            setBusy(false)
        }
    }

    const onClick = () => {
        if (active.peek()) return
        if (known() || !ap.requiresPassword) connect(null)
        else setExpanded(!expanded.peek())
    }

    return (
        <box class={active((a) => `list-item ap ${a ? "active" : ""}`)} orientation={Gtk.Orientation.VERTICAL}>
            <button class="list-row" onClicked={onClick}>
                <box spacing={12}>
                    <Icon name={createBinding(ap, "strength")(strengthIcon)} size={20} />
                    <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                        <label class="list-title" label={ap.ssid ?? "Hidden"} halign={Gtk.Align.START} ellipsize={3} />
                        <label
                            class="list-subtitle"
                            halign={Gtk.Align.START}
                            label={createComputed(() =>
                                busy()
                                    ? "Connecting…"
                                    : active()
                                      ? "Connected"
                                      : ap.requiresPassword
                                        ? known()
                                            ? "Saved"
                                            : "Secured"
                                        : "Open",
                            )}
                        />
                    </box>
                    {ap.requiresPassword && <Icon name="lock" size={16} class="dim" />}
                    <box visible={active}>
                        <button
                            class="pill-button"
                            onClicked={() => wifi.deactivate_connection().catch(console.error)}
                        >
                            <label label="Disconnect" />
                        </button>
                    </box>
                </box>
            </button>
            <revealer revealChild={expanded} transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN}>
                <box class="ap-password" orientation={Gtk.Orientation.VERTICAL} spacing={6}>
                    <box spacing={6}>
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
    const wifiBinding = createBinding(network, "wifi")
    const [query, setQuery] = createState("")
    const matches = (ssid: string | null) => !!ssid?.toLowerCase().includes(query().trim().toLowerCase())

    return (
        <box class="sidebar-page" orientation={Gtk.Orientation.VERTICAL} spacing={8}>
            <With value={wifiBinding}>
                {(wifi: AstalNetwork.Wifi | null) =>
                    wifi ? (
                        <box orientation={Gtk.Orientation.VERTICAL} spacing={8} vexpand>
                            <PageHeader title="Wi-Fi" onBack={onBack}>
                                <button
                                    class={createBinding(wifi, "scanning")((s) => `icon-button ${s ? "spinning" : ""}`)}
                                    tooltipText="Scan"
                                    onClicked={() => wifi.scan()}
                                >
                                    <Icon name="refresh" size={20} />
                                </button>
                                <switch
                                    valign={Gtk.Align.CENTER}
                                    active={createBinding(wifi, "enabled")}
                                    onNotifyActive={(self) => {
                                        if (self.active !== wifi.enabled) wifi.enabled = self.active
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
                                            const seen = new Map<string, AstalNetwork.AccessPoint>()
                                            for (const ap of createBinding(wifi, "accessPoints")()) {
                                                const ssid = ap.ssid
                                                if (!ssid || !matches(ssid)) continue
                                                const prev = seen.get(ssid)
                                                if (!prev || prev.strength < ap.strength) seen.set(ssid, ap)
                                            }
                                            const activeSsid = createBinding(wifi, "activeAccessPoint")()?.ssid
                                            return [...seen.values()].sort((a, b) =>
                                                a.ssid === activeSsid ? -1 : b.ssid === activeSsid ? 1 : b.strength - a.strength,
                                            )
                                        })}
                                        id={(ap: AstalNetwork.AccessPoint) => ap.ssid ?? ap.bssid}
                                    >
                                        {(ap: AstalNetwork.AccessPoint) => <AccessPoint ap={ap} wifi={wifi} />}
                                    </For>
                                    </box>
                                    <box
                                        visible={createComputed(
                                            () =>
                                                query().trim() !== "" &&
                                                !createBinding(wifi, "accessPoints")().some((ap) => matches(ap.ssid)),
                                        )}
                                    >
                                        <HiddenNetwork ssid={query} />
                                    </box>
                                </box>
                            </scrolledwindow>
                        </box>
                    ) : (
                        <box orientation={Gtk.Orientation.VERTICAL} vexpand>
                            <PageHeader title="Wi-Fi" onBack={onBack} />
                            <label class="dim" label="No Wi-Fi adapter" vexpand />
                        </box>
                    )
                }
            </With>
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
