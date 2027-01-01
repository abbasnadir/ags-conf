// The line above the pages that says which theme your changes apply to. They are only in the theme after you save them.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { activeTheme } from "../../shared/services/look/active-theme"
import { canUndo, changedGroups, discardChanges, hasChanges, setScope, undoLook } from "../../shared/services/look/theme-in-use"
import { Icon } from "../../shared/ui/Icon"
import { page, PageId } from "./nav"
import { offer } from "./Offer"
import { saveMine } from "./pages/theme/own-themes"
import { Visible } from "./rows/layout"

/** Pages with options that belong to a theme */
const PAGES: PageId[] = ["theme", "lock", "bar", "sidebar", "windows", "workspaces"]

function Button({ label, primary = false, visible = true, onClicked }: { label: string; primary?: boolean; visible?: Visible; onClicked: () => void }) {
    return (
        <button class={`pill-button ${primary ? "primary" : ""}`} valign={Gtk.Align.CENTER} visible={visible} onClicked={onClicked}>
            <label label={label} />
        </button>
    )
}

const offerAll = () =>
    offer(
        "Use in all themes",
        changedGroups.peek().map(({ id, label, icon, hint }) => ({ icon, title: label, hint, onChoose: () => setScope(id, "all") })),
    )

export function ChangesBar() {
    return (
        <box class={hasChanges((on) => `changes-bar ${on ? "changed" : ""}`)} spacing={8} visible={page((p) => PAGES.includes(p))}>
            <Icon name="palette" size={18} class="accent" />
            <label
                hexpand
                xalign={0}
                ellipsize={3}
                label={createComputed(() => (hasChanges() ? `Changes to “${activeTheme().name}” aren't saved` : `Changes apply to “${activeTheme().name}”`))}
            />
            <Button label="Undo" visible={canUndo} onClicked={undoLook} />
            <Button label="Discard" visible={hasChanges} onClicked={discardChanges} />
            <Button label="Use in all themes…" visible={hasChanges} onClicked={offerAll} />
            <Button label="Save" primary visible={hasChanges} onClicked={() => void saveMine()} />
        </box>
    )
}
