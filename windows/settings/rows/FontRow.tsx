// Row to pick one of the installed fonts, each written in itself. Those that can't write their name show other letters.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState, onCleanup } from "gnim"
import Pango from "gi://Pango"
import { timeout } from "../../../shared/lib/util"
import { ALL_WEIGHTS, findFonts, Font, fonts, isEven, isInstalled, nearest, WEIGHTS, weightsOf } from "../../../shared/services/look/fonts"
import { Option } from "../../../shared/settings/store"
import { SliderRow, SwitchRow } from "./controls"
import { Disclosure, Row, Visible } from "./layout"

/** For names that their own font can't write. The font of the shell can be a hard to read one. */
const NEUTRAL = "Google Sans Flex, Adwaita Sans, Noto Sans, sans-serif"

const written = (family: string) => {
    const look = new Pango.AttrList()
    look.insert(Pango.attr_family_new(family))
    return look
}

type Size = { option: Option<number>; usual: number; min: number; max: number; step: number; format: (v: number) => string }
/** `reset` is the value for the default, and `usual` the weight that it stands for. */
type Weight = { option: Option<string>; reset: string; usual: number }

/** Only the weights that the font has */
function WeightRow({ family, option, usual }: Omit<Weight, "reset"> & { family: Accessor<string> }) {
    const weights = createComputed(() => weightsOf(family()))
    const active = createComputed(() => nearest(weights(), Number(option()) || usual))
    return (
        <Row title="Weight">
            <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} maxChildrenPerLine={weights((all) => all.length)} columnSpacing={6} rowSpacing={6} halign={Gtk.Align.END}>
                {ALL_WEIGHTS.map((w) => (
                    <Gtk.FlowBoxChild visible={weights((all) => all.includes(w))} focusable={false}>
                        <button class={active((a) => `chip ${a === w ? "active" : ""}`)} onClicked={() => option.set(String(w))}>
                            <label label={WEIGHTS[w].label} />
                        </button>
                    </Gtk.FlowBoxChild>
                ))}
            </Gtk.FlowBox>
        </Row>
    )
}

function FontList({ option, even, isChanged, onReset }: { option: Option<string>; even: boolean; isChanged: Accessor<boolean>; onReset: () => void }) {
    /** Also those that can't write the language of this PC */
    const [all, setAll] = createState(false)
    const [hidden, setHidden] = createState(0)
    /** Also those whose letters have different widths */
    const [uneven, setUneven] = createState(!even)
    const [hiddenUneven, setHiddenUneven] = createState(0)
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
        const isChosen = (f: Font) => f.name.toLowerCase() === option.peek().toLowerCase()
        const found = fonts.peek().filter((f) => f.name.toLowerCase().includes(wanted))
        const fitting = uneven.peek() ? found.filter((f) => !even || f.readable || isChosen(f)) : found.filter((f) => isEven(f) || isChosen(f))
        // Hundreds of fonts for other alphabets would hide the few that somebody looks for.
        shown = all.peek() || wanted ? fitting : fitting.filter((f) => f.usual || isChosen(f))
        setHidden(fitting.length - shown.length)
        setHiddenUneven(uneven.peek() ? 0 : found.filter((f) => f.readable).length - fitting.filter((f) => f.readable).length)
        names.splice(0, names.get_n_items(), shown.map((f) => f.name))
        select()
    }
    onCleanup(fonts.subscribe(fill))
    onCleanup(option.get.subscribe(select))
    onCleanup(all.subscribe(fill))
    onCleanup(uneven.subscribe(fill))

    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8} hexpand>
            <box spacing={8}>
                <Gtk.SearchEntry $={(self) => (search = self)} hexpand placeholderText="Search" onSearchChanged={fill} />
                <button class="pill-button" valign={Gtk.Align.CENTER} visible={isChanged} onClicked={onReset}>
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
            <button class="pill-button" halign={Gtk.Align.START} visible={hiddenUneven((n) => n > 0)} onClicked={() => setUneven(true)}>
                <label label={hiddenUneven((n) => (n === 1 ? "Show 1 font that isn't made for terminals" : `Show ${n} fonts that aren't made for terminals`))} />
            </button>
            <button class="pill-button" halign={Gtk.Align.START} visible={hidden((n) => n > 0)} onClicked={() => setAll(true)}>
                <label label={hidden((n) => `Show ${n} fonts for other languages and symbols`)} />
            </button>
        </box>
    )
}

/** Everything about one font, folded into its row */
export function FontRow({
    title,
    hint,
    option,
    usual,
    family = option.get((name) => name || usual),
    even = false,
    size,
    weight,
    italic,
    visible = true,
}: {
    title: string
    hint?: string
    option: Option<string>
    /** Name of the default */
    usual: string
    /** The font that is in use, when `usual` isn't the name of one */
    family?: Accessor<string>
    /** First only those where every letter has the same width */
    even?: boolean
    /** Without it, the size is somewhere else */
    size?: Size
    weight: Weight
    italic?: Option<boolean>
    visible?: Visible
}) {
    const isChanged = createComputed(() => option() !== "" || (!!size && size.option() !== size.usual) || weight.option() !== weight.reset || !!italic?.())
    const reset = () => {
        option.set("")
        size?.option.set(size.usual)
        weight.option.set(weight.reset)
        italic?.set(false)
    }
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
                <FontList option={option} even={even} isChanged={isChanged} onReset={reset} />
                <box orientation={Gtk.Orientation.VERTICAL}>
                    {size && <SliderRow title="Size" {...size} />}
                    <WeightRow {...weight} family={family} />
                    {italic && <SwitchRow title="Italic" option={italic} />}
                </box>
            </box>
        </Disclosure>
    )
}
