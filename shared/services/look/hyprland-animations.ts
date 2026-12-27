// Animations of Hyprland that are picked in Customize > Personalization. The rest stays as it is in hyprland.lua.
import { evalLua, hypr, luaStr, reloadConfig } from "../../lib/hyprland"
import { settings } from "../../settings/options"

const WORKSPACE_STYLES = { slide: "slide", slidevert: "slidevert", glide: "slidefade 20%", fade: "fade", none: "" }
const WINDOW_STYLES = { pop: "popin 80%", slide: "slide", unfold: "gnomed", none: "" }

/** Which animations of Hyprland an option sets. Speeds are in tenths of a second. */
const GROUPS = [
    {
        option: settings.animations.workspaces,
        styles: WORKSPACE_STYLES,
        speeds: { workspaces: 3.5, workspacesIn: 3.5, workspacesOut: 3.5 },
    },
    {
        option: settings.animations.magic,
        styles: WORKSPACE_STYLES,
        speeds: { specialWorkspace: 3.5, specialWorkspaceIn: 3.5, specialWorkspaceOut: 3.5 },
    },
    { option: settings.animations.windows, styles: WINDOW_STYLES, speeds: { windowsIn: 4, windowsOut: 2.5 } },
]

function apply({ option, styles, speeds }: (typeof GROUPS)[number]) {
    const style = (styles as Record<string, string>)[option.peek()]
    if (style === undefined) return
    for (const [leaf, speed] of Object.entries(speeds)) {
        const how = style ? `enabled = true, speed = ${speed}, bezier = "default", style = ${luaStr(style)}` : "enabled = false"
        evalLua(`hl.animation({ leaf = "${leaf}", ${how} })`)
    }
}

export function initHyprlandAnimations() {
    const applyAll = () => GROUPS.forEach(apply)
    applyAll()
    // Hyprland forgets them when it reads its config again.
    hypr.connect("config-reloaded", applyAll)
    for (const group of GROUPS) {
        group.option.get.subscribe(() => (group.option.peek() === "config" ? reloadConfig() : apply(group)))
    }
}
