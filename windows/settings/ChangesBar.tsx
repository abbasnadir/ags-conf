// The line above the pages that says which theme your changes apply to. They are only in the theme after you save them.
import { createComputed } from "gnim"
import { activeTheme, isFromWallpaper } from "../../shared/services/look/themes/active-theme"
import { canUndo, changedGroups, discardChanges, hasChanges, setScope, undoLook } from "../../shared/services/look/themes/theme-in-use"
import { Icon } from "../../shared/ui/Icon"
import { page, PageId } from "./nav"
import { offer } from "./Offer"
import { saveMine } from "./pages/theme/own-themes"
import { PillButton } from "./rows/buttons"

/** Pages with options that belong to a theme */
const PAGES: PageId[] = ["theme", "lock", "bar", "sidebar", "windows", "workspaces"]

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
            <PillButton label="Undo" visible={canUndo} onClicked={undoLook} />
            <PillButton label="Discard" visible={hasChanges} onClicked={discardChanges} />
            <PillButton label="Use in all themes…" visible={hasChanges} onClicked={offerAll} />
            <PillButton label={activeTheme((t) => (isFromWallpaper(t) ? "Save as a new theme…" : "Save"))} primary visible={hasChanges} onClicked={() => void saveMine()} />
        </box>
    )
}
