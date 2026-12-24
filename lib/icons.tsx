import { Gtk, Gdk } from "ags/gtk4"
import { Accessor } from "gnim"
import GLib from "gi://GLib"
import AstalApps from "gi://AstalApps"

const display = Gdk.Display.get_default()!
const theme = Gtk.IconTheme.get_for_display(display)
theme.add_search_path(GLib.get_home_dir() + "/.local/share/icons")
theme.add_search_path(GLib.get_home_dir() + "/.icons")

let apps: AstalApps.Apps | null = null
function getApps() {
    if (!apps) apps = new AstalApps.Apps()
    return apps
}

const KNOWN: Record<string, string> = {
    "code-oss": "com.visualstudio.code.oss",
    "code": "visual-studio-code",
    "brave-browser": "brave-desktop",
    "zen": "zen-browser",
    "org.gnome.nautilus": "org.gnome.Nautilus",
}

const cache = new Map<string, string>()

/** Resolve a Hyprland window class to an icon name in the current theme. */
export function appIcon(cls: string | null | undefined): string {
    const fallback = "application-x-executable"
    if (!cls) return fallback
    const hit = cache.get(cls)
    if (hit) return hit

    const candidates = [cls, cls.toLowerCase(), KNOWN[cls.toLowerCase()], cls.split(".").pop()?.toLowerCase()]
    let result = candidates.find((c) => c && theme.has_icon(c))

    if (!result) {
        const lower = cls.toLowerCase()
        const app = getApps()
            .get_list()
            .find(
                (a) =>
                    a.wm_class?.toLowerCase() === lower ||
                    a.entry?.toLowerCase().replace(/\.desktop$/, "") === lower ||
                    a.executable?.toLowerCase().split(" ")[0].endsWith(lower),
            )
        if (app?.icon_name && theme.has_icon(app.icon_name)) result = app.icon_name
    }

    result ??= fallback
    cache.set(cls, result)
    return result
}

export function hasIcon(name: string) {
    return theme.has_icon(name)
}

type IconProps = {
    name: string | Accessor<string>
    size?: number
    fill?: boolean | Accessor<boolean>
    class?: string
    tooltip?: string
}

/** Material Symbols Rounded glyph, the font end-4 uses. Names are ligatures, e.g. "wifi". */
export function Icon({ name, size, fill, class: cls, tooltip }: IconProps) {
    const classes = ["icon", ...(cls ? cls.split(" ") : [])]
    const css = size ? `font-size: ${size}px;` : ""
    if (fill instanceof Accessor) {
        return (
            <label
                class={fill((f) => [...classes, f ? "fill" : ""].join(" "))}
                label={name}
                css={css}
                tooltipText={tooltip}
            />
        )
    }
    return (
        <label
            class={[...classes, fill ? "fill" : ""].join(" ")}
            label={name}
            css={css}
            tooltipText={tooltip}
        />
    )
}
