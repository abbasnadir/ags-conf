// The theme editor's settings, and what is open in it: "all" for the CSS of all themes, "examples", a theme as in
// theme.selected ("themes/My theme"), or a style.
import { createState } from "gnim"
import { StyleId } from "../../../../shared/services/look/custom-css"
import { settings } from "../../../../shared/settings/options"
import { detailOf } from "../../nav"

export const { css } = settings

/** A name that was chosen on the screen, for the editor of that style */
export const [chosen, setChosen] = createState<{ id: StyleId; code: string } | null>(null)

export const selected = detailOf<string>("editor")
export const isStyle = (place: string): place is StyleId => /^(own|theme)\//.test(place)
