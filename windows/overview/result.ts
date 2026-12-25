// What a search result is made of.
import GLib from "gi://GLib"
import { launch } from "../../shared/lib/util"

export interface Result {
    /** themed icon name (apps, windows) */
    icon?: string
    /** Material Symbols glyph, used when there is no themed icon */
    glyph?: string
    title: string
    subtitle?: string
    /** short hint shown on the right, e.g. "Launch" */
    action?: string
    activate: () => void
}

export const quote = (s: string) => GLib.shell_quote(s)

export function copy(text: string) {
    launch(`wl-copy ${quote(text)}`)
}
