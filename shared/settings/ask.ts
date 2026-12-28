// Which options need your OK when they come from ~/.config/ags-shell, because they could do harm: they send something to a
// website, unlock or turn off the PC, or change its fans. Changes in the Customize window never ask.
type Asks = (value: any, own: any) => boolean

const always: Asks = () => true
const later: Asks = (minutes, own) => minutes === 0 || (own !== 0 && minutes > own)

type Keys = Record<string, string>
/** Ids in shared/services/desktop/shortcuts.ts */
export const POWER_SHORTCUTS = ["lock", "sleep", "hibernate", "logout", "reboot", "poweroff"]
const isPower = ([id]: [string, string]) => POWER_SHORTCUTS.includes(id)
/** Shortcuts with those for power from somewhere else */
export const withPower = (keys: Keys, power: Keys): Keys =>
    Object.fromEntries([...Object.entries(keys).filter((k) => !isPower(k)), ...Object.entries(power).filter(isPower)])

/** By the names in settings.json. AI servers have a question of their own in the chat, see ai/servers.ts. */
export const ASKS: Record<string, Asks> = {
    "launcher.searchUrl": always,
    "ai.systemPrompt": always,
    "hardware.fanPath": always,
    "hardware.fanAuto": always,
    "hardware.fanMax": always,
    "power.powerButton": always,
    "power.sleepButton": always,
    "power.lid": always,
    // Locking earlier is fine.
    "idle.enabled": (on) => !on,
    "idle.lock": later,
    shortcuts: (keys, own) => POWER_SHORTCUTS.some((id) => keys[id] !== own[id]),
    // They were made for the hyprland.lua of somebody else, and could switch off shortcuts in yours.
    "shortcuts.hyprland": always,
}

/** The only one that also asks after an update, when everything else was already in use on this PC */
export const SITE = "launcher.searchUrl"

/** The usual value is always fine, except for these: without them the PC doesn't lock. */
export const LOCKING = ["idle.enabled", "idle.lock"]
