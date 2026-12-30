// The custom CSS settings, and which style is being edited.
import { StyleId } from "../../../../shared/services/look/custom-css"
import { settings } from "../../../../shared/settings/options"
import { detailOf } from "../../nav"

export const { css } = settings

/** Style on the detail screen */
export const selected = detailOf<StyleId>("css")
