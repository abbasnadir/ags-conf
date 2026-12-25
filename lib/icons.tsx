import { Gtk, Gdk } from "ags/gtk4"
import { Accessor } from "gnim"
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import AstalApps from "gi://AstalApps"
import { localPath } from "./image"
import { appBinary, getApps, onAppsChanged } from "./apps"

const display = Gdk.Display.get_default()!
const theme = Gtk.IconTheme.get_for_display(display)
theme.add_search_path(GLib.get_home_dir() + "/.local/share/icons")
theme.add_search_path(GLib.get_home_dir() + "/.icons")

const FALLBACK = "application-x-executable"
const EXTENSION = /\.(png|svg|xpm|ico|jpe?g)$/i

// Icons that sit loose in these folders are not part of any theme.
const LOOSE_DIRS = [
    `${GLib.get_user_data_dir()}/icons`,
    `${GLib.get_user_data_dir()}/pixmaps`,
    `${GLib.get_home_dir()}/.icons`,
    "/usr/local/share/pixmaps",
    "/usr/share/pixmaps",
    "/usr/share/icons",
]

const KNOWN: Record<string, string> = {
    "code-oss": "com.visualstudio.code.oss",
    "code": "visual-studio-code",
    "brave-browser": "brave-desktop",
    "zen": "zen-browser",
    "org.gnome.nautilus": "org.gnome.Nautilus",
}

const isFile = (path: string) => GLib.file_test(path, GLib.FileTest.IS_REGULAR)

/** Theme icon name or absolute file path for an icon as written in .desktop files, or null. */
export function findIcon(name: string | null | undefined): string | null {
    if (!name) return null
    let n = name
    if (n.startsWith("file://")) n = localPath(n) ?? ""
    if (n.startsWith("/")) {
        if (isFile(n)) return n
        n = n.split("/").pop()!
    }
    if (theme.has_icon(n)) return n

    const stem = n.replace(EXTENSION, "")
    for (const c of [stem, stem.toLowerCase()]) if (c && theme.has_icon(c)) return c
    if (stem.includes("/")) return null
    for (const dir of LOOSE_DIRS) {
        for (const ext of ["svg", "png", "xpm"]) {
            const path = `${dir}/${stem}.${ext}`
            if (isFile(path)) return path
        }
    }
    return null
}

function iconForEntry(app: AstalApps.Application): string | null {
    return (
        findIcon(app.icon_name) ??
        findIcon(app.entry?.replace(/\.desktop$/, "")) ??
        findIcon(appBinary(app)) ??
        findIcon(app.name?.toLowerCase().replace(/\s+/g, "-"))
    )
}

/** Icon for an installed app, always resolves to something drawable. */
export function desktopIcon(app: AstalApps.Application): string {
    return iconForEntry(app) ?? FALLBACK
}

const cache = new Map<string, string>()
theme.connect("changed", () => cache.clear())
onAppsChanged(() => cache.clear())

function resolveClass(cls: string): string | null {
    const lower = cls.toLowerCase()
    const steam = lower.match(/^steam_app_(\d+)$/)
    if (steam) return findIcon(`steam_icon_${steam[1]}`) ?? findIcon("steam")

    // The app's own .desktop file is the most reliable source.
    const list = getApps().get_list()
    const stem = (a: AstalApps.Application) => a.entry?.toLowerCase().replace(/\.desktop$/, "") ?? ""
    const app =
        list.find((a) => a.wm_class?.toLowerCase() === lower) ??
        list.find((a) => stem(a) === lower) ??
        list.find((a) => stem(a).split(".").pop() === lower) ??
        list.find((a) => appBinary(a).toLowerCase() === lower) ??
        list.find((a) => a.name?.toLowerCase() === lower)
    const fromApp = app ? iconForEntry(app) : null
    if (fromApp) return fromApp

    const names = [cls, KNOWN[lower], lower.replace(/\.exe$/, ""), lower.split(".").pop(), lower.split(/[-_ ]/)[0]]
    for (const n of names) {
        const icon = findIcon(n)
        if (icon) return icon
    }
    return null
}

/** Resolve a Hyprland window class to an icon (theme name or file path). */
export function appIcon(cls: string | null | undefined): string {
    if (!cls) return FALLBACK
    const hit = cache.get(cls)
    if (hit) return hit
    const icon = resolveClass(cls) ?? FALLBACK
    cache.set(cls, icon)
    return icon
}

/** Gtk.Image `gicon` for a result of findIcon/appIcon/desktopIcon. */
export function gicon(icon: string): Gio.Icon {
    return icon.startsWith("/")
        ? Gio.FileIcon.new(Gio.File.new_for_path(icon))
        : Gio.ThemedIcon.new(icon)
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
