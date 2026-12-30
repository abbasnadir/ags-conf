// The network page: networks around, with the saved ones and their settings behind it.
import { Gtk } from "ags/gtk4"
import { createState, createComputed, With, For } from "gnim"
import { AccessPoint, keyOf, networkState, scan, scanning, setWifiEnabled } from "../../shared/services/devices/network"
import { openPortal } from "../../shared/services/devices/portal"
import { closePopup } from "../../shared/services/popups"
import { Icon } from "../../shared/ui/Icon"
import { PageHeader } from "../PageHeader"
import { ConnectionPage } from "./ConnectionPage"
import { HiddenNetwork, Network } from "./Network"
import { SavedPage } from "./SavedPage"
import { openView, view } from "./view"

/** For cables, a Wi-Fi network has the button in its row. */
function SignIn() {
    return (
        <box class="list-item sign-in" spacing={12} visible={networkState((n) => n.internet === "portal" && !n.connected)}>
            <Icon name="captive_portal" size={22} />
            <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                <label class="list-title" label="Sign in to get internet" halign={Gtk.Align.START} />
                <label class="list-subtitle" label="This network needs you to sign in on its page." halign={Gtk.Align.START} />
            </box>
            <button class="pill-button primary" valign={Gtk.Align.CENTER} onClicked={() => (closePopup("sidebar"), openPortal())}>
                <label label="Open page" />
            </button>
        </box>
    )
}

/** Networks in reach */
function Around({ onBack }: { onBack: () => void }) {
    const [query, setQuery] = createState("")
    const matches = (ssid: string) => ssid.toLowerCase().includes(query().trim().toLowerCase())

    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8} hexpand visible={view((v) => v === "list")}>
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
                                <SignIn />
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
            <button class="pill-button wide" onClicked={() => openView("saved")}>
                <box spacing={6} halign={Gtk.Align.CENTER}>
                    <Icon name="settings" size={16} />
                    <label label="Saved networks and VPN" />
                </box>
            </button>
        </box>
    )
}

export default function WifiPage({ onBack }: { onBack: () => void }) {
    return (
        <box class="sidebar-page">
            <Around onBack={onBack} />
            <With value={view}>
                {(v) => (v === "saved" ? <SavedPage /> : v !== "list" && <ConnectionPage uuid={v} />)}
            </With>
        </box>
    )
}
