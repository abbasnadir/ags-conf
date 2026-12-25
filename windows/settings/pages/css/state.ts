// The custom CSS settings, and which style is being edited.
import { createState } from "gnim"
import { settings } from "../../../../shared/settings/options"

export const { css } = settings

/** Style on the detail screen */
export const [selected, setSelected] = createState<string | null>(null)

/** Leaves the detail screen; false when there was none. */
export function closeStyle() {
    const open = selected.peek() !== null
    setSelected(null)
    return open
}
