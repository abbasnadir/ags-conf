// Question while pairing: compare a number, or enter the one of the device.
import { Gtk } from "ags/gtk4"
import { With } from "gnim"
import { question as protect, visible } from "../../shared/lib/questions"
import { PairingQuestion, question } from "../../shared/services/devices/bluetooth-pairing"
import { Icon } from "../../shared/ui/Icon"

const TEXTS: Record<PairingQuestion["kind"], { hint: string; yes?: string; no: string }> = {
    confirm: { hint: "Does your device show the same number?", yes: "Yes, pair", no: "No" },
    show: { hint: "Type this on your device, then press Enter there.", no: "Hide" },
    pin: { hint: "Enter the PIN of your device. You can find it in the manual, or try 0000 or 1234.", yes: "Pair", no: "Cancel" },
    number: { hint: "Enter the number that your device shows.", yes: "Pair", no: "Cancel" },
    allow: { hint: "This device wants to connect to your PC. Only allow it if you started this yourself.", yes: "Allow", no: "Don't allow" },
}

function Card({ q }: { q: PairingQuestion }) {
    const { hint, yes, no } = TEXTS[q.kind]
    const enter = q.kind === "pin" || q.kind === "number"
    let entry: Gtk.Entry | null = null
    const accept = () => {
        const text = entry?.text.trim() ?? ""
        if (enter && (!text || (q.kind === "number" && !/^\d{1,6}$/.test(text)))) return entry?.grab_focus()
        q.answer(text)
    }
    return (
        <box class="list-item pairing" orientation={Gtk.Orientation.VERTICAL} spacing={8} hexpand $={protect}>
            <box spacing={12}>
                <Icon name="bluetooth" size={22} />
                <label class="list-title" label={visible(q.device)} hexpand xalign={0} ellipsize={3} />
            </box>
            {q.code !== "" && <label class="pairing-code" label={q.code} selectable />}
            <label class="list-subtitle" label={hint} wrap xalign={0} />
            {enter && (
                <entry
                    placeholderText={q.kind === "pin" ? "PIN" : "Number"}
                    onActivate={accept}
                    $={(self) => {
                        entry = self
                        self.connect("map", () => self.grab_focus())
                    }}
                />
            )}
            <box spacing={6} halign={Gtk.Align.END}>
                <button class="pill-button" onClicked={() => q.answer(null)}>
                    <label label={no} />
                </button>
                {yes && (
                    <button class="pill-button primary" onClicked={accept}>
                        <label label={yes} />
                    </button>
                )}
            </box>
        </box>
    )
}

export function Pairing() {
    return (
        <box>
            <With value={question}>{(q) => q && <Card q={q} />}</With>
        </box>
    )
}
