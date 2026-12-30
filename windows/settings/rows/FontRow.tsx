// Row to pick one of the installed fonts, each written in itself. Those that can't write their name show other letters.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState, onCleanup } from "gnim"
import Pango from "gi://Pango"
import { timeout } from "../../../shared/lib/util"
import { ALL_WEIGHTS, findFonts, Font, fonts, isEven, isInstalled, nearest, WEIGHTS, weightsOf } from "../../../shared/services/look/fonts"
import { Option } from "../../../shared/settings/store"
import { SwitchRow } from "./controls"
import { Disclosure, Row, Visible } from "./layout"

/** For names that their own font can't write. The font of the shell can be a hard to read one. */
const NEUTRAL = "Google Sans Flex, Adwaita Sans, Noto Sans, sans-serif"

const written = (family: string) => {
    const look = new Pango.AttrList()
    look.insert(Pango.attr_family_new(family))
    return look
}

type Style = { weight: Option<string>; italic: Option<boolean> }

/** Only the weights that the font has */
function StyleRows({ family, weight, italic, usualWeight }: Style & { family: Accessor<string>; usualWeight: number }) {
    const weights = createComputed(() => weightsOf(family()))
    const active = createComputed(() => nearest(weights(), Number(weight()) || usualWeight))
    return (
        <box orientation={Gtk.Orientation.VERTICAL}>
            <Row title="Weight" visible={weights((all) => all.length > 1)}>
                <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} maxChildrenPerLine={weights((all) => all.length)} columnSpacing={6} rowSpacing={6} halign={Gtk.Align.END}>
                    {ALL_WEIGHTS.map((w) => (
                        <Gtk.FlowBoxChild visible={weights((all) => all.includes(w))} focusable={false}>
                            <button class={active((a) => `chip ${a === w ? "active" : ""}`)} onClicked={() => weight.set(String(w))}>
                                <label label={WEIGHTS[w].label} />
                            </button>
                        </Gtk.FlowBoxChild>
                    ))}
                </Gtk.FlowBox>
            </Row>
            <SwitchRow title="Italic" option={italic} />
        </box>
    )
}

function FontList({ option, even, style }: { option: Option<string>; even: boolean; style?: Style }) {
    const isChanged = createComputed(() => option() !== "" || !!style?.weight() || !!style?.italic())
    const reset = () => {
        option.set("")
        style?.weight.set("")
        style?.italic.set(false)
    }
    /** Also those that can't write the language of this PC */
    const [all, setAll] = createState(false)
    const [hidden, setHidden] = createState(0)
    let search: Gtk.SearchEntry
    let shown: Font[] = []
    const names = new Gtk.StringList()
    const selection = new Gtk.SingleSelection({ model: names, autoselect: false, canUnselect: true })

    const factory = new Gtk.SignalListItemFactory()
    factory.connect("setup", (_, item) => {
        const box = new Gtk.Box({ spacing: 16 })
        box.append(new Gtk.Label({ xalign: 0, hexpand: true, ellipsize: Pango.EllipsizeMode.END }))
        box.append(new Gtk.Label({ xalign: 1 }))
        ;(item as Gtk.ListItem).child = box
    })
    factory.connect("bind", (_, object) => {
        const item = object as Gtk.ListItem
        const { name, readable, sample } = shown[item.position]
        const [label, letters] = [item.child!.get_first_child() as Gtk.Label, item.child!.get_last_child() as Gtk.Label]
        label.label = name
        label.attributes = written(readable ? name : NEUTRAL)
        letters.label = sample
        letters.attributes = written(name)
    })

    const select = () => {
        const at = shown.findIndex((f) => f.name.toLowerCase() === option.peek().toLowerCase())
        selection.selected = at < 0 ? Gtk.INVALID_LIST_POSITION : at
        return at
    }
    const fill = () => {
        const wanted = search.text.trim().toLowerCase()
        const fitting = fonts.peek().filter((f) => f.name.toLowerCase().includes(wanted) && (!even || isEven(f)))
        // Hundreds of fonts for other alphabets would hide the few that somebody looks for.
        shown = all.peek() || wanted ? fitting : fitting.filter((f) => f.usual || f.name === option.peek())
        setHidden(fitting.length - shown.length)
        names.splice(0, names.get_n_items(), shown.map((f) => f.name))
        select()
    }
    onCleanup(fonts.subscribe(fill))
    onCleanup(option.get.subscribe(select))
    onCleanup(all.subscribe(fill))

    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8} hexpand>
            <box spacing={8}>
                <Gtk.SearchEntry $={(self) => (search = self)} hexpand placeholderText="Search" onSearchChanged={fill} />
                <button class="pill-button" valign={Gtk.Align.CENTER} visible={isChanged} onClicked={reset}>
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
            <button class="pill-button" halign={Gtk.Align.START} visible={hidden((n) => n > 0)} onClicked={() => setAll(true)}>
                <label label={hidden((n) => `Show ${n} fonts for other languages and symbols`)} />
            </button>
        </box>
    )
}

export function FontRow({
    title,
    hint,
    option,
    usual,
    even = false,
    style,
    usualWeight = 400,
    visible = true,
}: {
    title: string
    hint?: string
    option: Option<string>
    /** Name of the default */
    usual: string
    /** Only those where every letter has the same width */
    even?: boolean
    /** For fonts whose weight can be changed too */
    style?: Style
    usualWeight?: number
    visible?: Visible
}) {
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
            <box orientation={Gtk.Orientation.VERTICAL} spacing={10} $={(self) => (list = self)}>
                <FontList option={option} even={even} style={style} />
                {style && <StyleRows {...style} family={option.get((name) => name || usual)} usualWeight={usualWeight} />}
            </box>
        </Disclosure>
    )
}
