// Parts of the shell whose background can be changed, and the options of each. What they turn into is in
// shared/services/look/surface-css.ts.
import { createComputed } from "gnim"
import { BARS } from "./bar"
import { settings } from "./options"
import { field, Option } from "./store"
import { Surface, SurfaceLook } from "./types"

export type SurfaceInfo = {
    id: Surface
    label: string
    icon: string
    /** Selectors, and the color of the palette that each of them has. Active ones keep that color. */
    widgets: Record<string, string>
    /** Follows "All windows" until it has something of its own */
    window?: boolean
    /** Opacity in the stylesheet, for parts that aren't windows */
    alpha?: number
    /** Corners in the stylesheet, at 100% roundness */
    radius: number
}

const window = (id: Surface, label: string, icon: string, selector = `#${id} .popup-surface`, radius = 28): SurfaceInfo => ({
    id,
    label,
    icon,
    widgets: { [selector]: "surface_container" },
    window: true,
    radius,
})
const card = (id: Surface, label: string, icon: string, selector: string, active?: string): SurfaceInfo => ({
    id,
    label,
    icon,
    widgets: active
        ? { [selector]: "surface_container_high", [`${selector}.active`]: active }
        : { [selector]: "surface_container_low" },
    radius: 22,
})

export const SURFACES: SurfaceInfo[] = [
    { id: "all", label: "All windows", icon: "select_window", widgets: {}, radius: 28 },
    window("sidebar", "Sidebar", "dock_to_right"),
    window("overview", "Overview", "grid_view"),
    window("media", "Music player", "music_note"),
    window("ai", "AI chat", "smart_toy", ".ai-panel"),
    window("settings", "Customize", "tune"),
    window("wallpaper", "Wallpapers", "wallpaper"),
    window("shortcuts", "List of shortcuts", "keyboard"),
    window("notifications", "Notifications", "notifications", ".notification.popup", 22),
    window("osd", "Volume display", "volume_up", ".osd", 40),
    {
        id: "session",
        label: "Power menu",
        icon: "power_settings_new",
        widgets: { "#session .session-button:not(:hover):not(:focus)": "surface_container_high" },
        alpha: 0.9,
        radius: 28,
    },
    { id: "question", label: "Your messages", icon: "chat", widgets: { ".ai-msg-user": "primary_container" }, radius: 20 },
    { id: "answer", label: "Answers", icon: "smart_toy", widgets: { ".ai-msg-assistant:not(.error)": "surface_container_high" }, radius: 20 },
    { id: "prompt", label: "Text field", icon: "edit", widgets: { ".ai-input-box": "surface_container_highest" }, radius: 22 },
    // Islands have no background of their own.
    { id: "top", label: "Top bar", icon: "toolbar", widgets: { ".bar.top:not(.islands)": "surface" }, radius: 22 },
    { id: "bottom", label: "Bottom bar", icon: "bottom_navigation", widgets: { ".bar.bottom:not(.islands)": "surface" }, radius: 22 },
    {
        id: "items",
        label: "Items in the bars",
        icon: "crop_16_9",
        widgets: {
            ".bar .bar-group:not(.active)": "surface_container",
            ".bar .launcher-button:not(.active)": "surface_container",
            ".bar.islands .bar-button:not(.active)": "surface_container",
        },
        alpha: 0.82,
        radius: 40,
    },
    card("wifi", "Wi-Fi", "wifi", ".tile.wifi", "primary"),
    card("bluetooth", "Bluetooth", "bluetooth", ".tile.bluetooth", "primary"),
    card("toggles", "Quick buttons", "toggle_on", ".round-toggle", "secondary_container"),
    card("sliders", "Sliders", "tune", ".sidebar .sliders"),
    card("player", "Music", "album", ".sidebar-media"),
    card("performance", "Performance", "speed", ".laptop-card"),
    card("tabs", "Notifications and calendar", "calendar_month", ".tabs-card"),
]

const INFO = Object.fromEntries(SURFACES.map((s) => [s.id, s])) as Record<Surface, SurfaceInfo>
export const surfaceInfo = (id: Surface) => INFO[id]

type Key = keyof SurfaceLook
export type SurfaceOptions = { [K in Key]-?: Option<Required<SurfaceLook>[K]> }

const looks = settings.theme.surfaces
const aiLook = settings.ai.look

/** These are saved under their own name, because they are older or used in more places. */
const ELSEWHERE: Partial<Record<Surface, Partial<Record<Key, Option<any>>>>> = {
    all: { opacity: settings.theme.panelOpacity },
    top: { opacity: BARS.top.opacity },
    bottom: { opacity: BARS.bottom.opacity },
    ai: { color: aiLook.background, opacity: aiLook.opacity, radius: aiLook.radius },
}

/** An option that shows something else until it is set. */
const withFallback = (option: Option<any>, get: () => unknown): Option<any> => {
    const value = createComputed(get)
    return Object.assign(() => value(), { get: value, peek: () => value.peek(), set: option.set })
}

/** What a part looks like without any changes. */
function usual({ id, window, alpha = 1, radius }: SurfaceInfo): Record<Key, unknown> {
    return {
        color: "",
        color2: "",
        direction: "down",
        opacity: window ? settings.theme.panelOpacity : alpha,
        image: "",
        strength: 0.5,
        blur: 0,
        fit: "cover",
        text: "",
        radius: withFallback(settings.theme.roundness, () => Math.min(40, Math.round(radius * settings.theme.roundness()))),
        border: window || id === "all" ? 1 : 0,
        borderColor: "",
        padding: 14,
        shadow: true,
    }
}
const KEYS = Object.keys(usual(SURFACES[0])) as Key[]

function makeOptions(info: SurfaceInfo): SurfaceOptions {
    const { id } = info
    const theme = usual(info)
    const make = (key: Key): Option<any> => {
        const elsewhere = ELSEWHERE[id]?.[key]
        if (id === "ai" && key === "color") return withFallback(elsewhere!, () => elsewhere!() || OPTIONS.all.color())
        const shared = info.window && key !== "opacity" ? withFallback(looks, () => looks().all?.[key] ?? read(theme[key])) : theme[key]
        const option = elsewhere ?? field<unknown>(looks, id, key, shared)
        return id === "all" ? forAll(key, option) : option
    }
    return Object.fromEntries(KEYS.map((key) => [key, make(key)])) as unknown as SurfaceOptions
}

const read = (value: unknown) => (typeof value === "function" ? value() : value)

/** Setting it takes away what single windows had instead. */
function forAll(key: Key, option: Option<any>): Option<any> {
    const set = (value: unknown) => {
        option.set(value)
        ELSEWHERE.ai![key]?.set(value)
        const next = { ...looks.peek() }
        for (const { id, window } of SURFACES) if (window && next[id]?.[key] !== undefined) next[id] = { ...next[id], [key]: undefined }
        looks.set(next)
    }
    return Object.assign(() => option(), { get: option.get, peek: option.peek, set })
}

const OPTIONS = {} as Record<Surface, SurfaceOptions>
for (const info of SURFACES) OPTIONS[info.id] = makeOptions(info)

export const surfaceOptions = (id: Surface) => OPTIONS[id]

/** These do nothing without a picture or a second color. */
const DETAILS: Key[] = ["strength", "blur", "fit", "direction"]
const keysOf = (look: SurfaceLook | undefined) =>
    KEYS.filter((key) => !DETAILS.includes(key) && look?.[key] !== undefined && look[key] !== "")

/** What differs from the stylesheet. The chat always has a background and corners of its own. */
export function changedKeys(id: Surface) {
    const own = looks()
    const keys = new Set<Key>([...keysOf(own[id]), ...(INFO[id].window ? keysOf(own.all) : [])])
    return id === "ai" ? keys.add("color").add("radius") : keys
}

/** Whether it has something of its own. */
export const isChanged = (id: Surface) => keysOf(looks()[id]).length > 0 || (id === "ai" && aiLook.background() !== "")

export function resetSurface(id: Surface) {
    const { [id]: _, ...rest } = looks.peek()
    looks.set(rest)
    if (id === "all") settings.theme.panelOpacity.set(0.97)
    if (id === "top" || id === "bottom") BARS[id].opacity.set(undefined as unknown as number)
    if (id === "ai") {
        aiLook.background.set("")
        aiLook.opacity.set(0.97)
        aiLook.radius.set(24)
    }
}
