// List of Bluetooth devices, pairing and connecting.
import { Gtk } from "ags/gtk4"
import AstalBluetooth from "gi://AstalBluetooth"
import Gio from "gi://Gio"
import { createBinding, createState, createComputed, With, For } from "gnim"
import { visible } from "../../shared/lib/questions"
import { bluetooth } from "../../shared/services/devices/bluetooth"
import { Icon } from "../../shared/ui/Icon"
import { question } from "../../shared/services/devices/bluetooth-pairing"
import { PageHeader } from "../PageHeader"
import { Pairing } from "./Pairing"

function deviceIcon(icon: string) {
    if (icon.includes("headset") || icon.includes("headphone")) return "headphones"
    if (icon.includes("audio") || icon.includes("speaker")) return "speaker"
    if (icon.includes("phone")) return "smartphone"
    if (icon.includes("mouse")) return "mouse"
    if (icon.includes("keyboard")) return "keyboard"
    if (icon.includes("gaming") || icon.includes("joystick")) return "stadia_controller"
    if (icon.includes("computer")) return "computer"
    return "bluetooth"
}

function Device({ device }: { device: AstalBluetooth.Device }) {
    const connected = createBinding(device, "connected")
    const connecting = createBinding(device, "connecting")
    const paired = createBinding(device, "paired")
    const trusted = createBinding(device, "trusted")
    const batteryLevel = createBinding(device, "batteryPercentage")
    const [error, setError] = createState("")
    const [pairing, setPairing] = createState(false)
    const readable = (e: unknown) => {
        const text = String(e).replace(/^.*:\s*/, "")
        if (/AuthenticationFailed|Authentication Failed/i.test(String(e))) return "The code was wrong, or the device refused. Try again."
        if (/Rejected|Canceled/i.test(String(e))) return "Cancelled"
        if (/page-timeout|Page Timeout|Host is down/i.test(String(e))) return "This device doesn't answer. Turn it on and move it closer."
        return text
    }

    const status = createComputed(() => {
        if (error()) return error()
        if (pairing()) return "Pairing…"
        if (connecting()) return "Connecting…"
        if (connected()) {
            const b = batteryLevel()
            return b > 0 ? `Connected · ${Math.round(b * 100)}%` : "Connected"
        }
        return paired() ? "Paired" : "Available"
    })

    const toggleConnection = async () => {
        setError("")
        try {
            if (device.connected) await device.disconnect_device()
            else {
                if (!device.trusted) device.set_trusted(true)
                await device.connect_device()
            }
        } catch (e) {
            setError(readable(e))
        }
    }

    // device.pair() blocks the whole shell until pairing ends, so call BlueZ directly.
    const pair = () => {
        setError("")
        setPairing(true)
        const path = `${device.adapter}/dev_${device.address.replaceAll(":", "_")}`
        Gio.DBus.system.call(
            "org.bluez", path, "org.bluez.Device1", "Pair", null, null,
            Gio.DBusCallFlags.NONE, 60000, null,
            (bus, res) => {
                setPairing(false)
                // A code to type on the device isn't needed any more.
                if (question.peek()?.kind === "show") question.peek()!.answer(null)
                try {
                    bus!.call_finish(res)
                    toggleConnection()
                } catch (e) {
                    setError(readable(e))
                }
            },
        )
    }

    return (
        <box class={connected((c) => `list-item device ${c ? "active" : ""}`)} spacing={12}>
            <Icon name={createBinding(device, "icon")((i) => deviceIcon(i ?? ""))} size={22} />
            <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                <label class="list-title" label={createBinding(device, "alias")((name) => visible(name ?? ""))} halign={Gtk.Align.START} ellipsize={3} />
                <label class="list-subtitle" label={status} halign={Gtk.Align.START} />
            </box>
            <With value={paired}>
                {(isPaired: boolean) =>
                    isPaired ? (
                        <box spacing={4}>
                            <button
                                class="icon-button"
                                tooltipText={trusted((t) => (t ? "Don't connect automatically" : "Connect automatically"))}
                                onClicked={() => device.set_trusted(!device.trusted)}
                            >
                                <Icon name={trusted((t) => (t ? "verified_user" : "shield"))} size={18} />
                            </button>
                            <button
                                class="icon-button"
                                tooltipText="Forget"
                                onClicked={() => bluetooth.adapter?.remove_device(device)}
                            >
                                <Icon name="delete" size={18} />
                            </button>
                            <button class={connected((c) => `pill-button ${c ? "" : "primary"}`)} onClicked={toggleConnection}>
                                <label label={connected((c) => (c ? "Disconnect" : "Connect"))} />
                            </button>
                        </box>
                    ) : (
                        <button
                            class="pill-button primary"
                            sensitive={pairing((p) => !p)}
                            onClicked={pair}
                        >
                            <label label="Pair" />
                        </button>
                    )
                }
            </With>
        </box>
    )
}

export default function BluetoothPage({ onBack }: { onBack: () => void }) {
    const powered = createBinding(bluetooth, "isPowered")
    const adapter = createBinding(bluetooth, "adapter")
    const devices = createComputed(() => {
        const list = createBinding(bluetooth, "devices")().filter((d) => d.name || d.alias)
        return list.sort((a, b) => {
            const ca = createBinding(a, "connected")()
            const cb = createBinding(b, "connected")()
            if (ca !== cb) return ca ? -1 : 1
            if (a.paired !== b.paired) return a.paired ? -1 : 1
            return (a.alias ?? "").localeCompare(b.alias ?? "")
        })
    })

    return (
        <box class="sidebar-page" orientation={Gtk.Orientation.VERTICAL} spacing={8}>
            <PageHeader title="Bluetooth" onBack={onBack}>
                <With value={adapter}>
                    {(a: AstalBluetooth.Adapter | null) =>
                        a && (
                            <button
                                class={createBinding(a, "discovering")((d) => `icon-button ${d ? "spinning" : ""}`)}
                                tooltipText={createBinding(a, "discovering")((d) => (d ? "Stop scanning" : "Scan"))}
                                sensitive={powered}
                                onClicked={() => (a.discovering ? a.stop_discovery() : a.start_discovery())}
                            >
                                <Icon name="refresh" size={20} />
                            </button>
                        )
                    }
                </With>
                <switch
                    valign={Gtk.Align.CENTER}
                    active={powered}
                    onNotifyActive={(self) => {
                        // the old bar called toggle() here, which flipped state twice on rebinds
                        if (bluetooth.adapter && self.active !== bluetooth.isPowered) {
                            bluetooth.adapter.powered = self.active
                        }
                    }}
                />
            </PageHeader>
            <Pairing />
            <With value={adapter}>
                {(a: AstalBluetooth.Adapter | null) =>
                    a && (
                        <box class="list-item" spacing={12} visible={powered}>
                            <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                                <label class="list-title" label="Visible to other devices" halign={Gtk.Align.START} />
                                <label class="list-subtitle" label="You can pair your phone with this PC for a few minutes." halign={Gtk.Align.START} />
                            </box>
                            <switch
                                valign={Gtk.Align.CENTER}
                                active={createBinding(a, "discoverable")}
                                onNotifyActive={(self) => {
                                    if (self.active === a.discoverable) return
                                    a.pairable = self.active
                                    a.discoverable = self.active
                                }}
                            />
                        </box>
                    )
                }
            </With>
            <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                    <label class="dim empty-label" label="Bluetooth is off" visible={powered((p) => !p)} vexpand />
                    <box orientation={Gtk.Orientation.VERTICAL} spacing={4} visible={powered}>
                        <For each={devices} id={(d) => d.address}>
                            {(d) => <Device device={d} />}
                        </For>
                    </box>
                </box>
            </scrolledwindow>
        </box>
    )
}
