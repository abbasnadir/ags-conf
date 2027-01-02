// Pictures that hang from the top bar or stand on the bottom one. The same parts that styles can use, see "Next to the bars" in docs/css.md.
import { Gtk } from "ags/gtk4"
import { createComputed, For, onCleanup } from "gnim"
import { decor as decorInUse, stylesInUse } from "../../../../../shared/services/look/css/custom-css"
import { Group, PARTS, mostWidth, partsInCss, play, pointed, setPointed, Shown, spaceSide, USUAL_WIDTH } from "../../../../../shared/services/look/decor"
import { Edge } from "../../../../../shared/settings/bar"
import { settings } from "../../../../../shared/settings/options"
import { field, Option } from "../../../../../shared/settings/store"
import { DecorPart } from "../../../../../shared/settings/types"
import { tell } from "../../../feedback"
import { PillButton, SmallButton } from "../../../rows/buttons"
import { ChoiceRow, px, SliderRow } from "../../../rows/controls"
import { choosePicture } from "../../../rows/ImageRow"
import { Disclosure, Row, Section } from "../../../rows/layout"
import { ScopeButton } from "../../../rows/ScopeButton"
import { Buttons, Deleted, FileName, Preview } from "./parts"

const { decor } = settings.theme
const GROUPS: { id: Group; label: string; place: string }[] = [
    { id: "left", label: "Left", place: "on the left" },
    { id: "center", label: "Center", place: "in the center" },
    { id: "right", label: "Right", place: "on the right" },
]
const COUNT = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"]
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

const sorted = (keys: string[], edge: Edge) => ORDER.map((place) => `${edge}-${place}`).filter((key) => keys.includes(key))
const groupOf = (key: string) => key.replace(/\d$/, "")
/** Those on the screen at the same side of a bar, from left to right */
const row = (key: string, all: Parts) => PARTS.map((n) => groupOf(key) + n).filter((k) => all[k] && !all[k].hidden)
const titleOf = (key: string) =>
    merged((all) => {
        const { place } = GROUPS.find((g) => g.id === key.split("-")[1])!
        const keys = row(key, all)
        return keys.length > 1 && keys.includes(key) ? `${COUNT[keys.indexOf(key)]} ${place}` : place[0].toUpperCase() + place.slice(1)
    })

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

/** Changes places with the next one that is shown. */
function move(key: string, by: -1 | 1) {
    const all = parts.peek()
    const keys = row(key, all)
    const other = keys[keys.indexOf(key) + by]
    if (other) parts.set({ ...all, [other]: all[key], [key]: all[other] })
}

/** Shows a change on the screen, also when the same was picked already. */
function shownAt<T>(key: string, what: Shown, option: Option<T>): Option<T> {
    const set = (value: T) => {
        option.set(value)
        play(key, what)
    }
    return Object.assign(() => option(), { get: option.get, peek: option.peek, set }) as Option<T>
}

function Part({ id }: { id: string }) {
    const image = field(parts, id, "image", "")
    const canMove = (by: number) => merged((all) => row(id, all)[row(id, all).indexOf(id) + by] !== undefined)
    const isOfTheme = inCss((css) => id in css)
    const isTop = id.startsWith("top")
    const side = spaceSide(id.split("-")[1]) === "right" ? "after" : "before"
    const width = shownAt(id, "size", field(parts, id, "width", USUAL_WIDTH))
    const shown = (
        <Disclosure title={titleOf(id)} start={(<Preview image={image.get} />) as JSX.Element} end={(<FileName image={image.get} />) as JSX.Element}>
            <Buttons
                isOfTheme={isOfTheme}
                isChanged={createComputed(() => isOfTheme() && id in decor())}
                onPick={image.set}
                onReset={() => reset(id)}
                onDelete={() => remove(id)}
            >
                <SmallButton icon="arrow_back" tip="Move to the left" sensitive={canMove(-1)} onClicked={() => move(id, -1)} />
                <SmallButton icon="arrow_forward" tip="Move to the right" sensitive={canMove(1)} onClicked={() => move(id, 1)} />
            </Buttons>
            <SliderRow title="Width" option={width} min={16} max={image.get(mostWidth)} step={2} format={px} />
            <SliderRow title={`Space ${side} it`} hint={`Below 0, it covers a part of the picture ${side} it.`} option={shownAt(id, "size", field(parts, id, "space", 0))} min={-200} max={800} step={2} format={px} />
            <ChoiceRow
                title="When the mouse is on it"
                option={shownAt(id, "mouse", field<NonNullable<DecorPart["mouse"]>>(parts, id, "mouse", "stay"))}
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
                option={shownAt(id, "windows", field<NonNullable<DecorPart["windows"]>>(parts, id, "windows", "stay"))}
                options={[
                    { id: "stay", label: "Stays" },
                    { id: "half", label: "Half hidden" },
                    { id: "hide", label: "Hidden" },
                ]}
            />
        </Disclosure>
    ) as Gtk.Widget
    const mouse = new Gtk.EventControllerMotion()
    const leave = () => pointed.peek() === id && setPointed("")
    mouse.connect("enter", () => setPointed(id))
    mouse.connect("leave", leave)
    shown.add_controller(mouse)
    onCleanup(leave)
    return shown
}

const DeletedPart = ({ id }: { id: string }) => <Deleted title={titleOf(id)} image={merged((all) => all[id]?.image ?? "")} onReset={() => reset(id)} />

export function NextToBar({ edge, title }: { edge: Edge; title: string }) {
    const keys = createComputed(() => {
        const [all, css] = [parts(), inCss()]
        return sorted(Object.keys(all), edge).flatMap((key) => (!all[key].hidden ? [key] : css[key] ? [`deleted ${key}`] : []))
    })
    return (
        <Section title={title} end={(<ScopeButton id="decor" />) as JSX.Element}>
            <box orientation={Gtk.Orientation.VERTICAL} visible={keys((k) => k.length > 0)}>
                <For each={keys}>{(key: string) => (key.startsWith("deleted ") ? <DeletedPart id={key.split(" ")[1]} /> : <Part id={key} />)}</For>
            </box>
            <Row title="Add a picture">
                <box spacing={6} valign={Gtk.Align.CENTER}>
                    {GROUPS.map(({ id, label }) => (
                        <PillButton label={`${label}…`} onClicked={() => void add(edge, id)} />
                    ))}
                </box>
            </Row>
        </Section>
    )
}
