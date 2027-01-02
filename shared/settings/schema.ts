// What the options with several values may look like in settings.json. Everything else is left out.
import { between, Check, color, date, either, flag, id, keys, line, listOf, MANY, mapOf, matching, number, oneOf, shape, text, time } from "../lib/check"
import { ColorOverrides } from "../lib/color"
import { picture } from "../lib/pictures/pictures"
import { BarLayout } from "./bar-layouts"
import { BatteryColors, BatterySet, ButtonAction, Changes, DecorPart, EdgeValues, SpecialWorkspace, SurfaceLook, Swap, Task, WorkspaceAnimation, WorkspaceKeys, WorkspaceLook } from "./types"

export const barStyle = oneOf("full", "floating", "islands")
export const buttonAction = oneOf<ButtonAction>("system", "menu", "sleep", "lock", "screen-off", "poweroff", "none")
export const workspaceAnimation = oneOf<WorkspaceAnimation>("config", "slide", "slidevert", "glide", "fade", "none")
export const workspaceStyle = oneOf("preview", "numbers", "dots")

const hex: Check<string> = (v) => color(v) || undefined
/** Removes a color that was "" to begin with */
export const overrides = shape<ColorOverrides>({ primary: hex, secondary: hex, tertiary: hex, surface: hex, on_surface: hex, container: hex, highlight: hex })

export const surfaces = mapOf(
    id,
    shape<SurfaceLook>({
        color,
        color2: color,
        direction: oneOf("down", "right", "diagonal"),
        opacity: between(0, 1),
        image: either(oneOf("wallpaper"), picture),
        strength: between(0, 1),
        blur: between(0, 5),
        fit: oneOf("cover", "contain", "tile"),
        text: color,
        radius: between(0, 100),
        border: between(0, 20),
        borderColor: color,
        padding: between(0, 100),
        shadow: flag,
    }),
    MANY,
)

/** By their place, such as "top-left-1" */
export const decorParts = mapOf(
    matching(/^(top|bottom)-(left|center|right)-[1-6]$/),
    shape<DecorPart>(
        {
            image: picture,
            width: between(16, 600),
            space: between(-400, 2000),
            mouse: oneOf("stay", "away", "swing", "grow", "glow"),
            windows: oneOf("stay", "half", "hide"),
            hidden: flag,
        },
        ["image"],
    ),
)

/** By the name of the file in the theme, such as "moss.png" */
export const swaps = mapOf(line, shape<Swap>({ image: picture, hidden: flag }), MANY)

/** The options check their values themselves, when a theme is used. */
const someLook = mapOf<unknown>(line, (v) => v ?? undefined)
export const changes = shape<Changes>({ look: someLook, dark: someLook, light: someLook })

const batteryColors = shape<BatteryColors>({
    good: color,
    mid: color,
    low: color,
    charging: color,
    second: color,
    empty: color,
    head: either(oneOf("none"), color),
})
export const batterySets = shape<Partial<Record<BatterySet, BatteryColors>>>({ health: batteryColors, theme: batteryColors })

/** Styles are files in one folder, so no path */
export const ownStyles = listOf(shape<{ file: string; on: boolean }>({ file: matching(/^[^/\p{Cc}]{1,200}$/u), on: flag }, ["file", "on"]))

const modules = listOf(id) as Check<any>
export const barLayout = shape<BarLayout>({
    "top-left": modules,
    "top-center": modules,
    "top-right": modules,
    "bottom-left": modules,
    "bottom-center": modules,
    "bottom-right": modules,
})

const edge = shape<Partial<EdgeValues>>({
    style: barStyle,
    height: between(20, 120),
    opacity: between(0, 1),
    padding: between(0, 40),
    sidePadding: between(0, 200),
    spacing: between(0, 100),
    gap: between(0, 100),
})
export const edges = shape<{ top?: Partial<EdgeValues>; bottom?: Partial<EdgeValues> }>({ top: edge, bottom: edge })

export const barItems = mapOf(id, mapOf<unknown>(id, either(either(flag, between(4, 100)), either(line, listOf(id)))), MANY)

const workspaceLook = {
    label: line,
    icon: line,
    look: oneOf("default", "preview", "numbers", "dots"),
    color,
}
const workspaceKeys = { key: keys, moveKey: keys }
/** A numbered workspace, or "name:" and its name. Hyprland allows any text there. */
export const workspaceRef = matching(/^([1-9]\d{0,5}|name:[^\p{C}]{1,60})$/u)
const ownLook: Check<WorkspaceLook> = (v) => {
    const look = shape<WorkspaceLook>(workspaceLook)(v)
    return look && Object.keys(look).length ? look : undefined
}
export const workspaces = mapOf(workspaceRef, ownLook, MANY)
export const keysOfWorkspaces = mapOf(workspaceRef, shape<WorkspaceKeys>(workspaceKeys), MANY)
/** Name of a magic workspace, without "special:" */
export const magicName = matching(/^[\p{L}\p{N}_.-]{1,60}$/u)
export const magicWorkspaces = listOf(shape<SpecialWorkspace>({ ...workspaceLook, ...workspaceKeys, name: magicName }, ["name"]), MANY)

export const shortcutKeys = mapOf(id, keys)
/** The names are shortcuts as they are in hyprland.lua */
export const hyprlandKeys = mapOf(line, keys)

const task = shape<Task>(
    {
        id,
        text,
        done: flag,
        date,
        time: either(oneOf(""), time),
        repeat: oneOf("", "daily", "weekly", "monthly"),
        reminded: line,
        snoozedUntil: number,
    },
    ["text"],
)
export const tasks = listOf(task)

type Panel = { x: number; y: number; width: number; height: number; docked: boolean }
export const panel = shape<Panel>({ x: between(-1, 20000), y: between(-1, 20000), width: between(200, 10000), height: between(200, 10000), docked: flag }, ["x", "y", "width", "height", "docked"])
