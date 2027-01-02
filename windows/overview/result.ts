// What a search result is made of.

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
