// What is open on the Themes page: "all" for the CSS of all themes, "examples", a style, or a theme as in theme.selected, such as
// "Forest" or "themes/My theme".
import { createState } from "gnim"
import { StyleId } from "../../../../shared/services/look/css/custom-css"
import { settings } from "../../../../shared/settings/options"
import { detailOf } from "../../nav"

export const { css } = settings

/** A name that was chosen on the screen, for the editor of that style */
export const [chosen, setChosen] = createState<{ id: StyleId; code: string } | null>(null)

export const selected = detailOf<string>("theme")
export const isStyle = (place: string): place is StyleId => /^(own|theme)\//.test(place)
