// Customize > Themes > Pictures next to the bars. The same parts that styles can use, see "Next to the bars" in docs/css.md.
import { Gtk } from "ags/gtk4"
import { createComputed, For } from "gnim"
import { pictureStyle, thumbnail } from "../../../../shared/lib/image"
import { activeTheme } from "../../../../shared/services/look/active-theme"
import { decor as decorInUse, stylesInUse } from "../../../../shared/services/look/custom-css"
import { Group, PARTS, partsInCss, play, USUAL_WIDTH } from "../../../../shared/services/look/decor"
import { Edge } from "../../../../shared/settings/bar"
import { settings } from "../../../../shared/settings/options"
import { field, Option } from "../../../../shared/settings/store"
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

/** Those that the styles in use have */
const inCss = createComputed(() => {
    decorInUse()
    return partsInCss(stylesInUse().map((s) => s.css).join("\n"))
})

type Parts = Record<string, DecorPart>
/** These and yours. One of a style becomes yours with its first change. */
const merged = createComputed((): Parts => ({ ...inCss(), ...decor() }))
const parts = Object.assign(() => merged(), {
    get: merged,
    peek: () => merged.peek(),
    set: (all: Parts) => decor.set(Object.fromEntries(Object.entries(all).filter(([key, part]) => part !== inCss.peek()[key]))),
}) as Option<Parts>

const fileName = (path: string) => path.split("/").pop() ?? path
const sorted = (keys: string[], edge: Edge) => ORDER.map((place) => `${edge}-${place}`).filter((key) => keys.includes(key))
function titleOf(key: string) {
    const [, group, n] = key.split("-")
    return `${GROUPS.find((g) => g.id === group)!.label} ${n}`
}

async function add(edge: Edge, group: Group) {
    const free = PARTS.find((n) => !parts.peek()[`${edge}-${group}-${n}`])
    if (!free) return tell("There is no more room here. Delete a picture first", true)
    const image = await choosePicture()
    if (image) parts.set({ ...parts.peek(), [`${edge}-${group}-${free}`]: { image } })
}

/** One of the theme as it came */
function reset(key: string) {
    const { [key]: _, ...rest } = decor.peek()
    decor.set(rest)
}

/** One of the theme would come back, so it's only hidden. */
function remove(key: string) {
    if (!inCss.peek()[key]) return reset(key)
    parts.set({ ...parts.peek(), [key]: { ...inCss.peek()[key], hidden: true } })
}

/** Changes places with the next one. */
function move(key: string, by: -1 | 1) {
    const [edge, group, n] = key.split("-")
    const other = `${edge}-${group}-${Number(n) + by}`
    const { [key]: one, [other]: two, ...rest } = parts.peek()
    const left = two ?? (inCss.peek()[key] && { ...inCss.peek()[key], hidden: true })
    parts.set({ ...rest, [other]: one, ...(left && { [key]: left }) })
}

/** Shows what was picked, also when it was picked already. */
function shownAt<T extends string>(key: string, option: Option<T>, windows = false): Option<T> {
    const set = (value: T) => {
        option.set(value)
        if (value !== "stay") play(key, windows)
    }
    return Object.assign(() => option(), { get: option.get, peek: option.peek, set }) as Option<T>
}

function Small({ icon, tip, sensitive = true, visible = true, onClicked }: { icon: string; tip: string; sensitive?: Visible; visible?: Visible; onClicked: () => void }) {
    return (
        <button class="icon-button small" tooltipText={tip} sensitive={sensitive} visible={visible} valign={Gtk.Align.CENTER} onClicked={onClicked}>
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
    const image = field(parts, id, "image", "")
    const n = Number(id.split("-")[2])
    const isOfTheme = inCss((css) => id in css)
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
                <Small icon="arrow_back" tip="Move to the left" sensitive={n > 1} onClicked={() => move(id, -1)} />
                <Small icon="arrow_forward" tip="Move to the right" sensitive={n < PARTS.length} onClicked={() => move(id, 1)} />
                <Small icon="restart_alt" tip="As it came with the theme" visible={createComputed(() => isOfTheme() && id in decor())} onClicked={() => reset(id)} />
                <Small icon="code" tip="Edit the CSS of the theme" visible={isOfTheme} onClicked={() => editTheme(activeTheme.peek().id)} />
                <Small icon="delete" tip="Delete" onClicked={() => remove(id)} />
            </box>
            <SliderRow title="Width" option={field(parts, id, "width", USUAL_WIDTH)} min={16} max={600} step={2} format={px} />
            <SliderRow title="Space before it" hint="Below 0, it covers a part of the picture before it." option={field(parts, id, "space", 0)} min={-200} max={800} step={2} format={px} />
            <ChoiceRow
                title="When the mouse is on it"
                option={shownAt(id, field<NonNullable<DecorPart["mouse"]>>(parts, id, "mouse", "stay"))}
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
                option={shownAt(id, field<NonNullable<DecorPart["windows"]>>(parts, id, "windows", "stay"), true)}
                options={[
                    { id: "stay", label: "Stays" },
                    { id: "half", label: "Half hidden" },
                    { id: "hide", label: "Hidden" },
                ]}
            />
        </Disclosure>
    )
}

/** One of the theme that was deleted */
const Deleted = ({ id }: { id: string }) => (
    <Row title={titleOf(id)} hint="It came with the theme, and you deleted it.">
        <Pill label="Bring back" onClicked={() => reset(id)} />
    </Row>
)

function EdgeSection({ edge, title }: { edge: Edge; title: string }) {
    const keys = createComputed(() => {
        const [all, css] = [parts(), inCss()]
        return sorted(Object.keys(all), edge).flatMap((key) => (!all[key].hidden ? [key] : css[key] ? [`deleted ${key}`] : []))
    })
    return (
        <Section title={title} end={(<ScopeButton id="decor" />) as JSX.Element}>
            <box orientation={Gtk.Orientation.VERTICAL} visible={keys((k) => k.length > 0)}>
                <For each={keys}>{(key: string) => (key.startsWith("deleted ") ? <Deleted id={key.split(" ")[1]} /> : <Part id={key} />)}</For>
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
