// Says in plain words where the CSS of a theme draws a picture, such as "Clock" for .clock:hover.
import { themePictures } from "../../shared/services/look/custom-css"
import { MODULE_INFO } from "../../shared/settings/bar"
import { BarModule } from "../../shared/settings/bar-layouts"
import { settings } from "../../shared/settings/options"
import { SURFACES } from "../../shared/settings/surfaces"
import { Surface } from "../../shared/settings/types"
import { reference } from "./pages/editor/docs"

/** `surface` is there when Customize has a background for the same part. */
export type Place = { label: string; surface?: Surface }

const withoutStates = (selector: string) => selector.replace(/:not\([^)]*\)|:[\w-]+(\([^)]*\))?|\.active\b/g, "").trim()
const surfaces = new Map(SURFACES.flatMap(({ id, label, widgets }) => Object.keys(widgets).map((s): [string, Place] => [withoutStates(s), { label, surface: id }])))

let described: Map<string, string> | null = null
function describe(code: string) {
    described ??= new Map(reference().flatMap((g) => g.entries.map((e): [string, string] => [e.code, e.text.split(/[.,`]/)[0].trim()])))
    return described.get(code)
}

const isItem = (name: string | undefined): name is BarModule => !!name && Object.hasOwn(MODULE_INFO, name)

export function placeOf(selector: string): Place {
    const text = withoutStates(selector)
    const last = text.split(/[\s>+~]+/).at(-1)!
    const edge = text.match(/\.(?:bar|decor)[\w.-]*\.(top|bottom)\b/)?.[1]
    if (edge && /\.decor\b/.test(text)) return { label: `Edge of the ${edge} bar` }
    const window = last === ".popup-surface" && SURFACES.find((s) => s.window && text.startsWith(`#${s.id} `))
    if (window) return { label: window.label, surface: window.id }
    const known = surfaces.get(text) ?? (edge && /\.bar\b/.test(last) ? surfaces.get(`.bar.${edge}`) : undefined)
    if (known) return known
    const item = last.match(/^(?:#item-|\.)([\w-]+)$/)?.[1]
    return { label: isItem(item) ? MODULE_INFO[item].label : (describe(text) || describe(last) || selector) }
}

/** Whether the theme draws a picture on a part */
export const hasThemePicture = (id: Surface) =>
    themePictures().some(({ name, selectors }) => !settings.theme.swapped()[name]?.hidden && selectors.some((s) => placeOf(s).surface === id))
