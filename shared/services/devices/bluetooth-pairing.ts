// Answers BlueZ when a device wants to pair: compare a number, type a PIN and so on. Without a program that
// does this ("agent") only devices without a code can be paired.
import AstalBluetooth from "gi://AstalBluetooth"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { SAFE_MODE } from "../../lib/util"
import { bluetooth } from "./bluetooth"

export interface PairingQuestion {
    device: string
    /**
     * confirm: both screens show `code`. show: type `code` on the device. pin / number: enter the code of the
     * device. allow: it only wants to connect.
     */
    kind: "confirm" | "show" | "pin" | "number" | "allow"
    code: string
    /** null = no */
    answer: (value: string | null) => void
}

const [question, setQuestion] = createState<PairingQuestion | null>(null)
export { question }

const PATH = "/ags/bluetooth/agent"
const INTERFACE = `<node><interface name="org.bluez.Agent1">
    <method name="Release"/>
    <method name="Cancel"/>
    <method name="RequestPinCode"><arg type="o" direction="in"/><arg type="s" direction="out"/></method>
    <method name="DisplayPinCode"><arg type="o" direction="in"/><arg type="s" direction="in"/></method>
    <method name="RequestPasskey"><arg type="o" direction="in"/><arg type="u" direction="out"/></method>
    <method name="DisplayPasskey"><arg type="o" direction="in"/><arg type="u" direction="in"/><arg type="q" direction="in"/></method>
    <method name="RequestConfirmation"><arg type="o" direction="in"/><arg type="u" direction="in"/></method>
    <method name="RequestAuthorization"><arg type="o" direction="in"/></method>
    <method name="AuthorizeService"><arg type="o" direction="in"/><arg type="s" direction="in"/></method>
</interface></node>`

const find = (path: string): AstalBluetooth.Device | undefined =>
    bluetooth.get_devices().find((d) => path.endsWith(d.address.replaceAll(":", "_")))
const digits = (number: number) => String(number).padStart(6, "0")

type Invocation = Gio.DBusMethodInvocation

/** Shows a question and sends its answer to BlueZ. */
function ask(call: Invocation, path: string, kind: PairingQuestion["kind"], code = "", reply = (_: string) => null as GLib.Variant | null) {
    question.peek()?.answer(null)
    setQuestion({
        device: find(path)?.alias ?? "A device",
        kind,
        code,
        answer: (value) => {
            setQuestion(null)
            if (value === null) call.return_dbus_error("org.bluez.Error.Rejected", "Rejected")
            else call.return_value(reply(value))
        },
    })
}

/** Shows a code that has to be typed on the device. There is nothing to answer. */
function show(call: Invocation, path: string, code: string) {
    setQuestion({ device: find(path)?.alias ?? "A device", kind: "show", code, answer: () => setQuestion(null) })
    call.return_value(null)
}

const cancel = (_: unknown, call: Invocation) => {
    setQuestion(null)
    call.return_value(null)
}

const agent = {
    ReleaseAsync: cancel,
    CancelAsync: cancel,
    RequestPinCodeAsync: ([path]: [string], call: Invocation) =>
        ask(call, path, "pin", "", (pin) => new GLib.Variant("(s)", [pin])),
    RequestPasskeyAsync: ([path]: [string], call: Invocation) =>
        ask(call, path, "number", "", (number) => new GLib.Variant("(u)", [Number(number) || 0])),
    DisplayPinCodeAsync: ([path, pin]: [string, string], call: Invocation) => show(call, path, pin),
    DisplayPasskeyAsync: ([path, number]: [string, number], call: Invocation) => show(call, path, digits(number)),
    RequestConfirmationAsync: ([path, number]: [string, number], call: Invocation) => ask(call, path, "confirm", digits(number)),
    RequestAuthorizationAsync: ([path]: [string], call: Invocation) => ask(call, path, "allow"),
    AuthorizeServiceAsync: ([path]: [string], call: Invocation) =>
        find(path)?.paired ? call.return_value(null) : ask(call, path, "allow"),
}

/** Kept here, or it would be cleaned up and stop answering. */
let exported: Gio.DBusExportedObject | null = null

export function initPairing() {
    if (SAFE_MODE) return
    exported = Gio.DBusExportedObject.wrapJSObject(INTERFACE, agent)
    exported.export(Gio.DBus.system, PATH)
    const manager = (method: string, args: GLib.Variant) =>
        Gio.DBus.system.call(
            "org.bluez", "/org/bluez", "org.bluez.AgentManager1", method, args, null,
            Gio.DBusCallFlags.NONE, -1, null,
            (bus, res) => {
                try {
                    bus!.call_finish(res)
                } catch (e) {
                    console.error(`bluetooth ${method}:`, e)
                }
            },
        )
    Gio.bus_watch_name(
        Gio.BusType.SYSTEM,
        "org.bluez",
        Gio.BusNameWatcherFlags.NONE,
        () => {
            manager("RegisterAgent", new GLib.Variant("(os)", [PATH, "KeyboardDisplay"]))
            manager("RequestDefaultAgent", new GLib.Variant("(o)", [PATH]))
        },
        () => setQuestion(null),
    )
}
