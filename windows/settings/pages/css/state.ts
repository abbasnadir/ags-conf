// The custom CSS settings, and which style is being edited.
import { createState } from "gnim"
import { StyleId } from "../../../../shared/services/look/custom-css"
import { settings } from "../../../../shared/settings/options"
import { detailOf } from "../../nav"

export const { css } = settings

/** A name that was chosen on the screen, for the editor of that style */
export const [chosen, setChosen] = createState<{ id: StyleId; code: string } | null>(null)

/** Style on the detail screen */
export const selected = detailOf<StyleId>("css")
