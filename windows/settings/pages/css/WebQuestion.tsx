// The pop-up with everything that a style wants from the web, before any of it is downloaded.
import { Gtk } from "ags/gtk4"
import { createComputed, With } from "gnim"
import Pango from "gi://Pango"
import { question, visible } from "../../../../shared/lib/questions"
import { siteOf, WebFile, WebKind } from "../../../../shared/lib/web-files"
import { styleName } from "../../../../shared/services/look/custom-css"
import { Icon } from "../../../../shared/ui/Icon"
import { allowWeb, initWebQuestion, refuseWeb, sourceOf, webQuestion, webStep } from "./web"

export const WEB_KINDS: Record<WebKind, { icon: string; label: string }> = {
    picture: { icon: "image", label: "Picture" },
    font: { icon: "text_fields", label: "Font" },
    style: { icon: "css", label: "Style" },
}

const count = (n: number) => (n === 1 ? "1 file" : `${n} files`)

function File({ file }: { file: WebFile }) {
    const source = sourceOf(file.address)
    const { icon, label } = WEB_KINDS[file.kind]
    const notes = [
        label,
        source !== file.address && `${siteOf(file.address)} sends you there`,
        /^http:/i.test(source) && "not encrypted, so it can be changed on the way",
    ]
    return (
        <box spacing={12}>
            <box valign={Gtk.Align.START}>
                <Icon name={icon} size={20} />
            </box>
            <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                <label label={visible(source)} xalign={0} maxWidthChars={58} wrap wrapMode={Pango.WrapMode.WORD_CHAR} selectable />
                <label class="hint" label={notes.filter(Boolean).join(", ")} xalign={0} maxWidthChars={58} wrap />
            </box>
        </box>
    )
}

export function WebQuestion(_: { $type?: string }) {
    initWebQuestion()
    const busy = webStep((s) => s >= 0)
    return (
        <box visible={webQuestion((q) => q !== null)} class="web-question-shade">
            <With value={webQuestion}>
                {(asked) =>
                    asked && (
                        <box
                            class="web-question"
                            orientation={Gtk.Orientation.VERTICAL}
                            spacing={12}
                            hexpand
                            vexpand
                            halign={Gtk.Align.CENTER}
                            valign={Gtk.Align.CENTER}
                            widthRequest={560}
                            $={question}
                        >
                            <label
                                class="web-question-title"
                                label={`Download ${count(asked.files.length)} for “${visible(styleName(asked.id))}”?`}
                                xalign={0}
                                maxWidthChars={64}
                                wrap
                            />
                            <scrolledwindow hscrollbarPolicy={Gtk.PolicyType.NEVER} propagateNaturalHeight maxContentHeight={260}>
                                <box orientation={Gtk.Orientation.VERTICAL} spacing={10}>
                                    {asked.files.map((file) => (
                                        <File file={file} />
                                    ))}
                                </box>
                            </scrolledwindow>
                            <label
                                label={`From ${[...new Set(asked.files.map((f) => siteOf(sourceOf(f.address))))].join(", ")}. These websites see your IP address. The files stay on this PC and are only downloaded once. They can't run commands, but a style can change how everything looks, and hide things. If it wants more files, you are asked again.`}
                                xalign={0}
                                maxWidthChars={64}
                                wrap
                                wrapMode={Pango.WrapMode.WORD_CHAR}
                            />
                            <box spacing={8} halign={Gtk.Align.END}>
                                <button class="pill-button" sensitive={busy((b) => !b)} onClicked={() => refuseWeb()}>
                                    <label label="Not now" />
                                </button>
                                <button class="pill-button" sensitive={busy((b) => !b)} onClicked={() => allowWeb()}>
                                    <label
                                        label={createComputed(() =>
                                            webStep() >= 0 ? `Downloading ${webStep() + 1} of ${asked.files.length}…` : "Download",
                                        )}
                                    />
                                </button>
                            </box>
                        </box>
                    )
                }
            </With>
        </box>
    )
}
