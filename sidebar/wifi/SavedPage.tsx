// All saved connections: Wi-Fi networks, cable and VPNs.
import { Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import { createComputed, For } from "gnim"
import { ConnectionKind, connections, connectSaved, disconnectSaved, importVpn, SavedConnection } from "../../shared/services/devices/connections"
import { notify } from "../../shared/services/desktop/notifications"
import { closePopup } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { PageHeader } from "../PageHeader"
import { closeView, openView } from "./view"

const ICONS: Record<ConnectionKind, string> = { wifi: "wifi", cable: "lan", vpn: "vpn_key" }
const STATES = { on: "Connected", connecting: "Connecting…", off: "" }

function Item({ uuid }: { uuid: string }) {
    const c = connections((all) => all.find((x) => x.uuid === uuid))
    const first = c.peek()!
    const state = c((x) => x?.state ?? "off")
    const toggle = async () => {
        const failed = await (state.peek() === "off" ? connectSaved(uuid) : disconnectSaved(uuid))
        if (failed) notify(first.name, failed.message)
    }
    return (
        <box class={state((s) => `list-item ${s === "on" ? "active" : ""}`)} spacing={4}>
            <button class="list-row" hexpand onClicked={() => openView(uuid)}>
                <box spacing={12}>
                    <Icon name={ICONS[first.kind]} size={20} />
                    <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                        <label class="list-title" label={c((x) => x?.name ?? "")} halign={Gtk.Align.START} ellipsize={3} />
                        <label class="list-subtitle" label={state((s) => STATES[s])} visible={state((s) => s !== "off")} halign={Gtk.Align.START} />
                    </box>
                    <Icon name="chevron_right" size={18} class="dim" />
                </box>
            </button>
            {first.kind === "vpn" && (
                <button class={state((s) => `pill-button ${s === "off" ? "primary" : ""}`)} valign={Gtk.Align.CENTER} onClicked={toggle}>
                    <label label={state((s) => (s === "off" ? "Connect" : "Disconnect"))} />
                </button>
            )}
        </box>
    )
}

function Group({ title, kind }: { title: string; kind: ConnectionKind }) {
    const ids = connections((all) => all.filter((c: SavedConnection) => c.kind === kind).map((c) => c.uuid))
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={4} visible={ids((i) => i.length > 0)}>
            <label class="section-label" label={title} halign={Gtk.Align.START} />
            <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                <For each={ids}>{(uuid: string) => <Item uuid={uuid} />}</For>
            </box>
        </box>
    )
}

function chooseVpn() {
    // The sidebar would cover the window to choose a file.
    closePopup("sidebar")
    const filter = new Gtk.FileFilter({ name: "VPN files (.conf, .ovpn)" })
    filter.add_suffix("conf")
    filter.add_suffix("ovpn")
    const dialog = new Gtk.FileDialog({ title: "Choose the file of the VPN", defaultFilter: filter })
    dialog.open(null, null, async (_, res) => {
        let file: Gio.File | null = null
        try {
            file = dialog.open_finish(res)
        } catch {
            return // cancelled
        }
        const path = file?.get_path()
        if (path) notify("VPN", (await importVpn(path)) || "Your VPN is added. You can connect it in Wi-Fi > Saved networks and VPN.")
    })
}

export function SavedPage() {
    const { openPortal } = settings
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8} hexpand>
            <PageHeader title="Saved networks and VPN" onBack={closeView} />
            <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={10}>
                    <box class="list-item" spacing={12}>
                        <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                            <label class="list-title" label="Open sign-in pages automatically" halign={Gtk.Align.START} />
                            <label class="list-subtitle" label="You see the sign-in page of a hotel, train or school in your browser." halign={Gtk.Align.START} />
                        </box>
                        <switch
                            valign={Gtk.Align.CENTER}
                            active={openPortal.get}
                            onNotifyActive={(self) => self.active !== openPortal.peek() && openPortal.set(self.active)}
                        />
                    </box>
                    <Group title="VPN" kind="vpn" />
                    <button class="pill-button" halign={Gtk.Align.START} onClicked={chooseVpn}>
                        <box spacing={6}>
                            <Icon name="add" size={16} />
                            <label label="Add a VPN from a file" />
                        </box>
                    </button>
                    <Group title="Cable" kind="cable" />
                    <Group title="Wi-Fi" kind="wifi" />
                    <label
                        class="dim empty-label"
                        label="Nothing saved yet"
                        visible={createComputed(() => connections().length === 0)}
                    />
                </box>
            </scrolledwindow>
        </box>
    )
}
