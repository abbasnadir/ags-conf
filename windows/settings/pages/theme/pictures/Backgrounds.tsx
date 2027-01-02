// Pictures in the bars, windows and other parts: those picked as a background in Customize, and those that the CSS of the theme draws.
import { Gtk } from "ags/gtk4"
import { createComputed, For } from "gnim"
import { themePictures } from "../../../../../shared/services/look/css/custom-css"
import { settings } from "../../../../../shared/settings/options"
import { changedKeys, SURFACES, surfaceInfo, surfaceOptions } from "../../../../../shared/settings/surfaces"
import { Surface } from "../../../../../shared/settings/types"
import { offer } from "../../../Offer"
import { placeOf } from "../../../picture-places"
import { choosePicture, ImageOptions } from "../../../rows/ImageRow"
import { PillButton } from "../../../rows/buttons"
import { Disclosure, Row, Section } from "../../../rows/layout"
import { ScopeButton } from "../../../rows/ScopeButton"
import { Buttons, Deleted, FileName, Preview } from "./parts"

const { swapped, surfaces } = settings.theme

/** A window only has what was picked for all of them until it has its own. */
const ownImage = (id: Surface) => surfaces()[id]?.image ?? ""
const picked = createComputed(() => SURFACES.filter(({ id }) => ownImage(id)).map(({ id }) => id))

/** A picture or color that was picked for a part covers the one of the theme. */
const isCovered = (id: Surface | undefined) => !!id && ["image", "color"].some((key) => changedKeys(id).has(key as "image"))
const inCss = createComputed(() => {
    const all = themePictures().flatMap(({ name, path, selectors }) => {
        const places = selectors.map(placeOf).filter((p) => !isCovered(p.surface))
        return places.length ? [{ name, path, title: [...new Set(places.map((p) => p.label))].join(", ") }] : []
    })
    // A theme can have several at the same place.
    return all.map((one) => {
        const same = all.filter((p) => p.title === one.title)
        return same.length > 1 ? { ...one, title: `${one.title} ${same.indexOf(one) + 1}` } : one
    })
})

function Picked({ id }: { id: Surface }) {
    const options = surfaceOptions(id)
    const { image } = options
    return (
        <Disclosure title={surfaceInfo(id).label} start={<Preview image={image.get} /> as JSX.Element} end={<FileName image={image.get} /> as JSX.Element}>
            <Buttons isOfTheme={false} isChanged={false} onPick={image.set} onReset={() => {}} onDelete={() => image.set("")} />
            <ImageOptions options={options} />
        </Disclosure>
    )
}

function reset(name: string) {
    const { [name]: _, ...rest } = swapped.peek()
    swapped.set(rest)
}
const swap = (name: string, to: { image?: string; hidden?: boolean }) => swapped.set({ ...swapped.peek(), [name]: to })

function InCss({ name, path, title }: { name: string; path: string; title: string }) {
    const image = swapped.get((all) => all[name]?.image || path)
    return (
        <Disclosure title={title} start={<Preview image={image} /> as JSX.Element} end={<FileName image={image} /> as JSX.Element}>
            <Buttons
                isOfTheme
                isChanged={swapped.get((all) => name in all)}
                onPick={(to) => swap(name, { image: to })}
                onReset={() => reset(name)}
                onDelete={() => swap(name, { hidden: true })}
            />
        </Disclosure>
    )
}

function add() {
    const free = SURFACES.filter(({ id }) => !ownImage(id))
    offer(
        "Where should the picture be?",
        free.map(({ id, label, icon }) => ({
            icon,
            title: label,
            onChoose: () => void choosePicture().then((path) => path && surfaceOptions(id).image.set(path)),
        })),
    )
}

export function Backgrounds() {
    const rows = createComputed(() => [
        ...picked().map((id) => JSON.stringify({ id })),
        ...inCss().map((p) => JSON.stringify({ ...p, isDeleted: !!swapped()[p.name]?.hidden })),
    ])
    return (
        <Section title="In the bars, windows and sidebar" end={(<ScopeButton id="backgrounds" />) as JSX.Element}>
            <box orientation={Gtk.Orientation.VERTICAL} visible={rows((r) => r.length > 0)}>
                <For each={rows}>
                    {(row: string) => {
                        const { id, name, path, title, isDeleted } = JSON.parse(row)
                        if (id) return <Picked id={id} />
                        if (isDeleted) return <Deleted title={title} image={swapped.get(() => path)} onReset={() => reset(name)} />
                        return <InCss name={name} path={path} title={title} />
                    }}
                </For>
            </box>
            <Row title="Add a picture">
                <PillButton label="Choose where…" onClicked={add} />
            </Row>
        </Section>
    )
}
