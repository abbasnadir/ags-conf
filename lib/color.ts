// Small color helpers for user-defined theme colors. All colors are "#rrggbb" strings.

export type Hsl = { h: number; s: number; l: number }

/** Accepts "#rgb", "rrggbb" and "#rrggbb"; returns null for anything else. */
export function parseHex(text: string): string | null {
    const m = text.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i)
    if (!m) return null
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1]
    return `#${h.toLowerCase()}`
}

function rgb(hex: string): [number, number, number] {
    const n = parseInt(hex.slice(1), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function toHex(channels: number[]) {
    return "#" + channels.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("")
}

/** `amount` of `b` mixed into `a` (0 = a, 1 = b). */
export function mix(a: string, b: string, amount: number) {
    const y = rgb(b)
    return toHex(rgb(a).map((c, i) => c + (y[i] - c) * amount))
}

function luminance(hex: string) {
    const [r, g, b] = rgb(hex).map((c) => {
        const v = c / 255
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
}

/** Near-black or near-white, whichever reads better on `bg`. */
export function readableOn(bg: string) {
    return contrast("#17161a", bg) >= contrast("#f4f2f7", bg) ? "#17161a" : "#f4f2f7"
}

export function hexToHsl(hex: string): Hsl {
    const [r, g, b] = rgb(hex).map((c) => c / 255)
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const d = max - min
    const l = (max + min) / 2
    if (d === 0) return { h: 0, s: 0, l }
    const s = d / (1 - Math.abs(2 * l - 1))
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    return { h: h * 60, s, l }
}

export function hslToHex({ h, s, l }: Hsl) {
    const a = s * Math.min(l, 1 - l)
    const f = (n: number) => {
        const k = (n + h / 30) % 12
        return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
    }
    return toHex([f(0), f(8), f(4)])
}

export type ColorRole = "primary" | "secondary" | "tertiary" | "surface" | "on_surface"
export type ColorOverrides = Partial<Record<ColorRole, string>>

const NEUTRAL = /^(surface|background|outline|on_surface|on_background|inverse_surface|inverse_on_surface)/

/**
 * Matugen tints every surface with the wallpaper's color, which turns warm wallpapers into brown mud,
 * and washes the accent out to a pastel. Keep the surfaces close to grey and the accent clear.
 */
export function refine(palette: Record<string, string>, dark: boolean) {
    const c = { ...palette }
    for (const [name, value] of Object.entries(c)) {
        if (!NEUTRAL.test(name)) continue
        const hsl = hexToHsl(value)
        c[name] = hslToHex({ ...hsl, s: Math.min(hsl.s * 0.4, 0.14) })
    }
    for (const role of ["primary", "tertiary"]) {
        const { h, s, l } = hexToHsl(c[role])
        if (s > 0.12) c[role] = hslToHex(dark ? { h, s: s * 0.95, l: Math.max(l - 0.06, 0.7) } : { h, s: Math.min(1, s * 1.4), l })
        c[`on_${role}`] = readableOn(c[role])
    }
    // Selected chips and tabs: a calm tint of the accent instead of a third color.
    c.secondary_container = mix(c.surface_container_highest, c.primary, dark ? 0.24 : 0.22)
    c.on_secondary_container = mix(c.on_surface, c.primary, 0.15)
    return c
}

/** Applies hand-picked colors on top of a generated palette, deriving the roles that depend on them. */
export function applyOverrides(palette: Record<string, string>, o: ColorOverrides, dark: boolean) {
    const c = { ...palette }

    if (o.surface) {
        dark = hexToHsl(o.surface).l < 0.5
        const s = o.surface
        const up = dark ? "#ffffff" : "#000000"
        c.surface = c.surface_dim = c.background = s
        c.surface_container_lowest = mix(s, dark ? "#000000" : "#ffffff", 0.3)
        c.surface_container_low = mix(s, up, 0.03)
        c.surface_container = mix(s, up, 0.055)
        c.surface_container_high = mix(s, up, 0.09)
        c.surface_container_highest = mix(s, up, 0.13)
        c.surface_bright = c.surface_variant = mix(s, up, 0.17)
        if (!o.on_surface && contrast(c.on_surface, s) < 7) c.on_surface = readableOn(s)
    }
    if (o.on_surface) c.on_surface = o.on_surface
    if (o.surface || o.on_surface) {
        c.on_background = c.on_surface
        c.on_surface_variant = mix(c.on_surface, c.surface, 0.22)
        c.outline = mix(c.on_surface, c.surface, 0.45)
        c.outline_variant = mix(c.on_surface, c.surface, 0.75)
        c.inverse_surface = c.on_surface
        c.inverse_on_surface = c.surface
    }

    // Selected chips and tabs use the secondary color, so keep it in tune with a custom accent.
    const secondary = o.secondary ?? (o.primary && mix(o.primary, c.on_surface, 0.4))
    for (const [role, value] of [["primary", o.primary], ["secondary", secondary], ["tertiary", o.tertiary]] as const) {
        if (!value) continue
        c[role] = value
        c[`on_${role}`] = readableOn(value)
        c[`${role}_container`] = mix(value, c.surface, dark ? 0.65 : 0.75)
        c[`on_${role}_container`] = mix(value, dark ? "#ffffff" : "#000000", 0.7)
    }
    return c
}
