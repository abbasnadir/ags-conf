// Says whether options belong to the theme in use or to all themes, and changes that.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { activeTheme } from "../../../shared/services/look/themes/active-theme"
import { scopeOf, setScope } from "../../../shared/services/look/themes/theme-in-use"
import { groupCalled, GroupId } from "../../../shared/settings/scopes"
import { Icon } from "../../../shared/ui/Icon"
import { offer } from "../Offer"
import { Visible } from "./layout"

export function ScopeButton({ id, visible = true }: { id: GroupId; visible?: Visible }) {
    const group = groupCalled(id)
    const scope = createComputed(() => scopeOf(group))
    const ask = () =>
        offer(`${group.label}: where do your changes apply?`, [
            { icon: "palette", title: `Only in “${activeTheme.peek().name}”`, hint: "Every theme has its own.", onChoose: () => setScope(id, "theme") },
            { icon: "done_all", title: "In all themes", hint: "It stays as it is now when you pick another theme.", onChoose: () => setScope(id, "all") },
        ])
    return (
        <button class="scope-button" valign={Gtk.Align.CENTER} visible={visible} onClicked={ask}>
            <box spacing={4}>
                <Icon name={scope((s) => (s === "theme" ? "palette" : "done_all"))} size={14} />
                <label label={scope((s) => (s === "theme" ? "This theme" : "All themes"))} />
                <Icon name="expand_more" size={14} />
            </box>
        </button>
    )
}
