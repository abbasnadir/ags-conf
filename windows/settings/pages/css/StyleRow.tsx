// One style in a list, with everything that can be done with it.
import { Gtk } from "ags/gtk4"
import { isEditable, kindOf, moveStyle, problems, removeStyle, setStyleOn, StyleId, styleName } from "../../../../shared/services/look/custom-css"
import { Icon } from "../../../../shared/ui/Icon"
import { tell } from "../../feedback"
import { goTo } from "../../nav"
import { offerCopy } from "../theme/own-themes"
import { css } from "./state"
import { missing } from "./web"

function Small({ icon, tip, onClicked }: { icon: string; tip: string; onClicked: () => void }) {
    return (
        <button class="icon-button small" tooltipText={tip} valign={Gtk.Align.CENTER} onClicked={onClicked}>
            <Icon name={icon} size={18} />
        </button>
    )
}

/** `isMain` = the style that a theme is built on, which is always the first one. `canCopy` = the user may look at it already. */
export function StyleRow({ id, isMain = false, canCopy = true }: { id: StyleId; isMain?: boolean; canCopy?: boolean }) {
    const isForAll = kindOf(id) === "own"
    const editable = isEditable(id)
    const on = css.own.get((all) => all.find((s) => `own/${s.file}` === id)?.on ?? false)
    return (
        <box class="settings-row" spacing={8}>
            {isForAll && (
                <switch
                    valign={Gtk.Align.CENTER}
                    tooltipText="Use this style"
                    active={on}
                    onNotifyActive={(self) => self.active !== on.peek() && setStyleOn(id, self.active)}
                />
            )}
            <button class="disclosure" hexpand onClicked={() => goTo(`css/${id}`)}>
                <box spacing={10}>
                    <label class="settings-title" label={isMain ? "Main style" : styleName(id)} hexpand xalign={0} ellipsize={3} marginStart={isForAll ? 8 : 0} />
                    <label class="hint" label="Files not downloaded" visible={missing((m) => !!m[id])} />
                    <label
                        class="error-text"
                        visible={problems((p) => !!p[id])}
                        label={problems((p) => `${p[id]?.length ?? 0} problem${p[id]?.length === 1 ? "" : "s"}`)}
                    />
                    <label class="row-value" label={editable ? "Edit" : "View"} />
                    <Icon name="chevron_right" size={20} class="dim" />
                </box>
            </button>
            {canCopy && <Small icon="content_copy" tip={isForAll ? "Copy to a theme" : "Copy to another theme"} onClicked={() => offerCopy(id)} />}
            {editable && !isMain && <Small icon="arrow_upward" tip="Move up" onClicked={() => moveStyle(id, -1)} />}
            {editable && !isMain && <Small icon="arrow_downward" tip="Move down" onClicked={() => moveStyle(id, 1)} />}
            {editable && (
                <Small
                    icon="delete"
                    tip="Move to trash"
                    onClicked={() => {
                        const name = isMain ? "Main style" : styleName(id)
                        removeStyle(id)
                        tell(`“${name}” is in the trash`)
                    }}
                />
            )}
        </box>
    )
}

/** `onAdd` gets the name, and says which style to open. */
export function AddStyle({ example, onAdd }: { example: string; onAdd: (name: string) => StyleId | null }) {
    let entry: Gtk.Entry
    const add = () => {
        const name = entry.text.trim()
        if (!name) return entry.grab_focus()
        entry.text = ""
        const id = onAdd(name)
        if (id) goTo(`css/${id}`)
        else tell("The shell can't add a style here", true)
    }
    return (
        <box class="settings-row" spacing={6}>
            <entry hexpand placeholderText={`New style, e.g. ${example}`} $={(self) => (entry = self)} onActivate={add} />
            <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={add}>
                <label label="Add" />
            </button>
        </box>
    )
}
