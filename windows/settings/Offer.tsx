// A small pop-up inside of the Customize window with a few things to choose from.
import { Gtk } from "ags/gtk4"
import { createState, With } from "gnim"
import { popupOpen } from "../../shared/services/popups"
import { Icon } from "../../shared/ui/Icon"
import { Texts } from "./rows/layout"

type Choice = { icon: string; title: string; hint?: string; onChoose: () => void }
/** With a `name`, it asks for one that starts out like this. */
type Offer = { title: string; choices: Choice[]; name?: string; onName?: (name: string) => void }

const [offered, setOffered] = createState<Offer | null>(null)
export const offer = (title: string, choices: Choice[]) => setOffered({ title, choices })

export const offerName = (title: string, name: string, onName: (name: string) => void) => setOffered({ title, choices: [], name, onName })

/** False when there was nothing to choose. */
export function closeOffer() {
    const wasOpen = offered.peek() !== null
    setOffered(null)
    return wasOpen
}

function NameField({ name, onName }: { name: string; onName: (name: string) => void }) {
    let entry: Gtk.Entry
    const done = () => {
        const text = entry.text.trim()
        if (!text) return entry.grab_focus()
        closeOffer()
        onName(text)
    }
    return (
        <box spacing={6}>
            <entry hexpand text={name} $={(self) => ((entry = self), self.connect("map", () => self.grab_focus()))} onActivate={done} />
            <button class="pill-button" onClicked={done}>
                <label label="Save" />
            </button>
        </box>
    )
}

export function Offered(_: { $type?: string }) {
    popupOpen("settings").subscribe(() => popupOpen("settings").peek() || closeOffer())
    return (
        <box visible={offered((o) => o !== null)} class="web-question-shade">
            <With value={offered}>
                {(open) =>
                    open && (
                        <box
                            class="settings-offer"
                            orientation={Gtk.Orientation.VERTICAL}
                            spacing={12}
                            hexpand
                            vexpand
                            halign={Gtk.Align.CENTER}
                            valign={Gtk.Align.CENTER}
                            widthRequest={460}
                        >
                            <label class="web-question-title" label={open.title} xalign={0} maxWidthChars={50} wrap />
                            {open.onName && <NameField name={open.name ?? ""} onName={open.onName} />}
                            <scrolledwindow visible={open.choices.length > 0} hscrollbarPolicy={Gtk.PolicyType.NEVER} propagateNaturalHeight maxContentHeight={330}>
                                <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                                    {open.choices.map(({ icon, title, hint, onChoose }) => (
                                        <button class="list-item" onClicked={() => (closeOffer(), onChoose())}>
                                            <box spacing={12}>
                                                <Icon name={icon} size={20} class="dim" />
                                                <Texts title={title} hint={hint} />
                                            </box>
                                        </button>
                                    ))}
                                </box>
                            </scrolledwindow>
                            <button class="pill-button" halign={Gtk.Align.END} onClicked={() => closeOffer()}>
                                <label label="Cancel" />
                            </button>
                        </box>
                    )
                }
            </With>
        </box>
    )
}
