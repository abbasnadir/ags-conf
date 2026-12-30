// Row to pick one of the installed fonts, each written in itself.
import { Gtk } from "ags/gtk4"
import { createComputed, onCleanup } from "gnim"
import Pango from "gi://Pango"
import { timeout } from "../../../shared/lib/util"
import { findFonts, Font, fonts, isInstalled } from "../../../shared/services/look/fonts"
import { Option } from "../../../shared/settings/store"
import { Disclosure, Visible } from "./layout"

function FontList({ option }: { option: Option<string> }) {
    let search: Gtk.SearchEntry
    let shown: Font[] = []
    const names = new Gtk.StringList()
    const selection = new Gtk.SingleSelection({ model: names, autoselect: false, canUnselect: true })

    const factory = new Gtk.SignalListItemFactory()
    factory.connect("setup", (_, item) => {
        ;(item as Gtk.ListItem).child = new Gtk.Label({ xalign: 0, ellipsize: Pango.EllipsizeMode.END })
    })
    factory.connect("bind", (_, object) => {
        const item = object as Gtk.ListItem
        const label = item.child as Gtk.Label
        const { name, readable } = shown[item.position]
        label.label = name
        const look = new Pango.AttrList()
        if (readable) look.insert(Pango.attr_family_new(name))
        label.attributes = look
    })

    const select = () => {
        const at = shown.findIndex((f) => f.name.toLowerCase() === option.peek().toLowerCase())
        selection.selected = at < 0 ? Gtk.INVALID_LIST_POSITION : at
        return at
    }
    const fill = () => {
        const wanted = search.text.trim().toLowerCase()
        shown = fonts.peek().filter((f) => f.name.toLowerCase().includes(wanted))
        names.splice(0, names.get_n_items(), shown.map((f) => f.name))
        select()
    }
    onCleanup(fonts.subscribe(fill))
    onCleanup(option.get.subscribe(select))

    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8} hexpand>
            <box spacing={8}>
                <Gtk.SearchEntry $={(self) => (search = self)} hexpand placeholderText="Search" onSearchChanged={fill} />
                <button class="pill-button" valign={Gtk.Align.CENTER} visible={option.get((name) => name !== "")} onClicked={() => option.set("")}>
                    <label label="Default" />
                </button>
            </box>
            <scrolledwindow class="font-list" heightRequest={240} hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                <Gtk.ListView
                    model={selection}
                    factory={factory}
                    singleClickActivate
                    onActivate={(_, at) => option.set(shown[at].name)}
                    $={(self) => {
                        fill()
                        self.connect("map", () => {
                            const at = select()
                            if (at >= 0) self.scroll_to(at, Gtk.ListScrollFlags.NONE, null)
                        })
                    }}
                />
            </scrolledwindow>
        </box>
    )
}

export function FontRow({ title, hint, option, usual, visible = true }: { title: string; hint?: string; option: Option<string>; usual: string; visible?: Visible }) {
    const value = createComputed(() => {
        fonts()
        const name = option()
        return isInstalled(name) ? name || usual : `${name} (not installed)`
    })
    let list: Gtk.Widget
    // Once it has folded out. The mouse wheel scrolls the list and not the page, so all of it has to be in view.
    const show = () =>
        timeout(260, () => {
            const page = list.get_ancestor(Gtk.ScrolledWindow.$gtype) as Gtk.ScrolledWindow | null
            const [ok, bounds] = page ? list.compute_bounds(page) : [false, null]
            if (page && ok) page.vadjustment.value += Math.max(0, bounds!.get_y() + bounds!.get_height() + 16 - page.get_height())
        })
    return (
        <Disclosure title={title} hint={hint} visible={visible} onOpen={show} end={(<label class="row-value" label={value} ellipsize={Pango.EllipsizeMode.END} $={(self) => self.connect("map", findFonts)} />) as JSX.Element}>
            <box $={(self) => (list = self)}>
                <FontList option={option} />
            </box>
        </Disclosure>
    )
}
