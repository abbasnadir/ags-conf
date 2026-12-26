// Takes back the last theme or copied look. Hidden when there is nothing to take back.
import { Gtk } from "ags/gtk4"
import { undoLook, undoName } from "../../../shared/services/look/saved-themes"
import { Icon } from "../../../shared/ui/Icon"

export function UndoButton() {
    return (
        <button class="pill-button" valign={Gtk.Align.CENTER} visible={undoName((n) => n !== "")} onClicked={undoLook}>
            <box spacing={6}>
                <Icon name="undo" size={16} />
                <label label={undoName((n) => `Undo ${n}`)} ellipsize={3} maxWidthChars={24} />
            </box>
        </button>
    )
}
