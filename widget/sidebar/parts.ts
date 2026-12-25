// Names and icons of everything that can be arranged in the sidebar, for the settings window.
// The widgets themselves are in Sidebar.tsx.
export type Part = { id: string; label: string; icon: string }

export const SECTIONS: Part[] = [
    { id: "connections", label: "Wi-Fi and Bluetooth", icon: "wifi" },
    { id: "toggles", label: "Quick buttons", icon: "toggle_on" },
    { id: "sliders", label: "Sliders", icon: "tune" },
    { id: "media", label: "Music", icon: "music_note" },
    { id: "performance", label: "Performance", icon: "speed" },
    { id: "tabs", label: "Notifications and calendar", icon: "notifications" },
]

export const BUTTONS: Part[] = [
    { id: "screenshot", label: "Screenshot", icon: "screenshot_region" },
    { id: "picker", label: "Color picker", icon: "colorize" },
    { id: "wallpaper", label: "Wallpapers", icon: "palette" },
    { id: "ai", label: "AI chat", icon: "smart_toy" },
    { id: "lock", label: "Lock", icon: "lock" },
    { id: "settings", label: "Customize", icon: "settings" },
    { id: "power", label: "Power", icon: "power_settings_new" },
]

export const TOGGLES: Part[] = [
    { id: "dnd", label: "Do not disturb", icon: "do_not_disturb_on" },
    { id: "nightlight", label: "Night light", icon: "nightlight" },
    { id: "caffeine", label: "Keep awake", icon: "coffee" },
    { id: "mic", label: "Microphone", icon: "mic" },
    { id: "dark", label: "Dark mode", icon: "dark_mode" },
    { id: "gaming", label: "Gaming mode", icon: "sports_esports" },
    { id: "saver", label: "Battery mode", icon: "energy_savings_leaf" },
]

export const SLIDERS: Part[] = [
    { id: "volume", label: "Volume", icon: "volume_up" },
    { id: "mic", label: "Microphone", icon: "mic" },
    { id: "brightness", label: "Brightness", icon: "brightness_medium" },
]
