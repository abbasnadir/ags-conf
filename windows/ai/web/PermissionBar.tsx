// Question of a website, e.g. to use the camera.
import { Gtk } from "ags/gtk4"
import { question } from "../../../shared/lib/questions"
import { questions } from "./permissions"

/** Asks whether a page may use the camera, the clipboard and so on. */
export function PermissionBar() {
    return (
        <box visible={questions((q) => q.length > 0)}>
            <box class="ai-web-ask" orientation={Gtk.Orientation.VERTICAL} spacing={8} hexpand $={question}>
                <label
                    label={questions(([q]) => (q ? `${q.site.replace(/^https?:\/\//, "")} wants to ${q.what}` : ""))}
                    wrap
                    xalign={0}
                />
                <box spacing={6} halign={Gtk.Align.END}>
                    <button class="pill-button" onClicked={() => questions.peek()[0]?.answer(false)}>
                        <label label="Don't allow" />
                    </button>
                    <button class="pill-button primary" onClicked={() => questions.peek()[0]?.answer(true)}>
                        <label label="Allow" />
                    </button>
                </box>
            </box>
        </box>
    )
}
