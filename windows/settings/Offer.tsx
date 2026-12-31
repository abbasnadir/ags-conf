// A small pop-up inside of the Customize window with a few things to choose from.
import { Gtk } from "ags/gtk4"
import { createState, With } from "gnim"
import { popupOpen } from "../../shared/services/popups"
import { Icon } from "../../shared/ui/Icon"
import { Texts } from "./rows/layout"

type Choice = { icon: string; title: string; hint?: string; onChoose: () => void }
type Offer = { title: string; choices: Choice[] }

const [offered, setOffered] = createState<Offer | null>(null)
export const offer = (title: string, choices: Choice[]) => setOffered({ title, choices })

/** False when there was nothing to choose. */
export function closeOffer() {
    const wasOpen = offered.peek() !== null
    setOffered(null)
    return wasOpen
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
                            <scrolledwindow hscrollbarPolicy={Gtk.PolicyType.NEVER} propagateNaturalHeight maxContentHeight={330}>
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
