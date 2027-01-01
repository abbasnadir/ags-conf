// Customize > Themes > Pictures next to the bars. The same parts that styles can use, see "Next to the bars" in docs/css.md.
import { Gtk } from "ags/gtk4"
import { createComputed, For } from "gnim"
import { pictureStyle, thumbnail } from "../../../../shared/lib/image"
import { activeTheme } from "../../../../shared/services/look/active-theme"
import { decor as decorInUse, stylesInUse } from "../../../../shared/services/look/custom-css"
import { Group, PARTS, partsInCss, USUAL_WIDTH } from "../../../../shared/services/look/decor"
import { Edge } from "../../../../shared/settings/bar"
import { settings } from "../../../../shared/settings/options"
import { field } from "../../../../shared/settings/store"
import { DecorPart } from "../../../../shared/settings/types"
import { Icon } from "../../../../shared/ui/Icon"
import { tell } from "../../feedback"
import { goBack } from "../../nav"
import { ChoiceRow, px, SliderRow } from "../../rows/controls"
import { choosePicture } from "../../rows/ImageRow"
import { Disclosure, Page, Row, Section, Visible } from "../../rows/layout"
import { ScopeButton } from "../../rows/ScopeButton"
import { editTheme } from "./own-themes"

const { decor } = settings.theme
const GROUPS: { id: Group; label: string }[] = [
    { id: "left", label: "Left" },
    { id: "center", label: "Center" },
    { id: "right", label: "Right" },
]
const ORDER = GROUPS.flatMap(({ id }) => PARTS.map((n) => `${id}-${n}`))

/** Those that the styles in use have, and that weren't replaced here */
const inCss = createComputed(() => {
    decorInUse()
    const own = decor()
    return Object.fromEntries(Object.entries(partsInCss(stylesInUse().map((s) => s.css).join("\n"))).filter(([key]) => !own[key]?.image))
})

const fileName = (path: string) => path.split("/").pop() ?? path
const sorted = (keys: string[], edge: Edge) => ORDER.map((place) => `${edge}-${place}`).filter((key) => keys.includes(key))
function titleOf(key: string) {
    const [, group, n] = key.split("-")
    return `${GROUPS.find((g) => g.id === group)!.label} ${n}`
}

const change = (key: string, part: Partial<DecorPart>) => decor.set({ ...decor.peek(), [key]: { ...decor.peek()[key], image: decor.peek()[key]?.image ?? "", ...part } })

async function add(edge: Edge, group: Group) {
    const taken = { ...inCss.peek(), ...decor.peek() }
    const free = PARTS.find((n) => !taken[`${edge}-${group}-${n}`])
    if (!free) return tell("There is no more room here. Delete a picture first", true)
    const image = await choosePicture()
    if (image) change(`${edge}-${group}-${free}`, { image })
}

function remove(key: string) {
    const { [key]: _, ...rest } = decor.peek()
    decor.set(rest)
}

/** Changes places with the next one. */
function move(key: string, by: -1 | 1) {
    const [edge, group, n] = key.split("-")
    const other = `${edge}-${group}-${Number(n) + by}`
    const { [key]: one, [other]: two, ...rest } = decor.peek()
    decor.set({ ...rest, [other]: one, ...(two && { [key]: two }) })
}

function Small({ icon, tip, sensitive = true, onClicked }: { icon: string; tip: string; sensitive?: Visible; onClicked: () => void }) {
    return (
        <button class="icon-button small" tooltipText={tip} sensitive={sensitive} valign={Gtk.Align.CENTER} onClicked={onClicked}>
            <Icon name={icon} size={18} />
        </button>
    )
}

const Pill = ({ label, onClicked }: { label: string; onClicked: () => void }) => (
    <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={onClicked}>
        <label label={label} />
    </button>
)

function Part({ id }: { id: string }) {
    const image = field(decor, id, "image", "")
    const n = Number(id.split("-")[2])
    const canMove = (by: number) => inCss((css) => PARTS.includes(n + by) && !css[id.replace(/\d$/, String(n + by))])
    const isTop = id.startsWith("top")
    return (
        <Disclosure
            title={titleOf(id)}
            end={(<label class="row-value" label={image.get(fileName)} ellipsize={3} maxWidthChars={28} />) as JSX.Element}
        >
            <box spacing={6}>
                <box class="theme-picture" css={image.get((path) => pictureStyle(thumbnail(path)))} widthRequest={100} heightRequest={64} />
                <box hexpand />
                <Pill label="Another picture…" onClicked={() => void choosePicture().then((path) => path && image.set(path))} />
                <Small icon="arrow_back" tip="Move to the left" sensitive={canMove(-1)} onClicked={() => move(id, -1)} />
                <Small icon="arrow_forward" tip="Move to the right" sensitive={canMove(1)} onClicked={() => move(id, 1)} />
                <Small icon="delete" tip="Delete" onClicked={() => remove(id)} />
            </box>
            <SliderRow title="Width" option={field(decor, id, "width", USUAL_WIDTH)} min={16} max={600} step={2} format={px} />
            <SliderRow title="Space before it" hint="Below 0, it covers a part of the picture before it." option={field(decor, id, "space", 0)} min={-200} max={800} step={2} format={px} />
            <ChoiceRow
                title="When the mouse is on it"
                option={field<NonNullable<DecorPart["mouse"]>>(decor, id, "mouse", "stay")}
                options={[
                    { id: "stay", label: "Nothing" },
                    { id: "away", label: "Moves away" },
                    { id: "swing", label: "Swings" },
                    { id: "grow", label: "Grows" },
                    { id: "glow", label: "Lights up" },
                ]}
            />
            <ChoiceRow
                title="While windows are open"
                hint={isTop ? "It moves up behind the bar." : "It moves down behind the bar."}
                option={field<NonNullable<DecorPart["windows"]>>(decor, id, "windows", "stay")}
                options={[
                    { id: "stay", label: "Stays" },
                    { id: "half", label: "Half hidden" },
                    { id: "hide", label: "Hidden" },
                ]}
            />
        </Disclosure>
    )
}

/** One that the theme brings */
function CssPart({ id }: { id: string }) {
    const part = inCss.peek()[id]
    const replace = async () => {
        const image = await choosePicture()
        if (image) change(id, { ...part, image })
    }
    return (
        <Row title={titleOf(id)} hint={`${fileName(part?.image ?? "")}, from the CSS of this theme`}>
            <Pill label="Replace…" onClicked={() => void replace()} />
            <Pill label="Edit CSS" onClicked={() => editTheme(activeTheme.peek().id)} />
        </Row>
    )
}

function EdgeSection({ edge, title }: { edge: Edge; title: string }) {
    const keys = createComputed(() => {
        const [own, css] = [decor(), inCss()]
        // A row says everything about a part that isn't in the options below it.
        return sorted([...Object.keys(own), ...Object.keys(css)], edge).map((key) => (css[key] ? `css ${key} ${css[key].image}` : key))
    })
    return (
        <Section title={title} end={(<ScopeButton id="decor" />) as JSX.Element}>
            <box orientation={Gtk.Orientation.VERTICAL} visible={keys((k) => k.length > 0)}>
                <For each={keys}>{(key: string) => (key.startsWith("css ") ? <CssPart id={key.split(" ")[1]} /> : <Part id={key} />)}</For>
            </box>
            <Row title="Add a picture">
                <box spacing={6} valign={Gtk.Align.CENTER}>
                    {GROUPS.map(({ id, label }) => (
                        <Pill label={`${label}…`} onClicked={() => void add(edge, id)} />
                    ))}
                </box>
            </Row>
        </Section>
    )
}

export function DecorScreen() {
    return (
        <Page
            title="Pictures next to the bars"
            hint="Use PNG pictures with a transparent background. You can still click everything behind them."
            onBack={goBack}
        >
            <EdgeSection edge="top" title="Hanging from the top bar" />
            <EdgeSection edge="bottom" title="Standing on the bottom bar" />
        </Page>
    )
}
