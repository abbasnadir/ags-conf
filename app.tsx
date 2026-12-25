import app from "ags/gtk4/app"
import { Gdk, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createRoot } from "gnim"
import style from "./styles/main.scss"

import { initCss } from "./services/css"
import { initTheme, setMode, toggleMode } from "./services/theme"
import { undoLook } from "./services/looks"
import { restoreWallpaper, randomWallpaper, setWallpaper } from "./services/wallpaper"
import { applyPreset, restorePreset, Preset, screenshot, setBrightness, brightness, caffeine, setCaffeineEnabled } from "./services/system"
import { initIdle } from "./services/idle"
import { initPower, pressed, runPower, setScreen } from "./services/power"
import { setFan, FanMode } from "./services/laptop"
import { initTasks } from "./services/tasks"
import { initShortcuts } from "./services/shortcuts"
import * as status from "./services/status"
import { settings } from "./lib/settings"
import { openPopup, closePopup, togglePopup, closeAllPopups, isPopup } from "./lib/popup"

import Bar from "./widget/bar/Bar"
import Corners from "./widget/corners/Corners"
import Osd from "./widget/osd/Osd"
import NotificationPopups from "./widget/notifications/Popups"
import Sidebar from "./widget/sidebar/Sidebar"
import MediaPopup from "./widget/media/MediaPopup"
import Session from "./widget/session/Session"
import WallpaperPicker from "./widget/wallpaper/WallpaperPicker"
import Overview from "./widget/overview/Overview"
import Settings from "./widget/settings/Settings"
import { toggleAi } from "./widget/ai/AiPanel"
import { lock, restoreLock } from "./widget/lock/Lock"

/** Create windows for every monitor and keep them in sync with hotplug. */
function perMonitor(make: (m: Gdk.Monitor) => Gtk.Window | Gtk.Window[]) {
    const mounted = new Map<Gdk.Monitor, { windows: Gtk.Window[]; dispose: () => void }>()
    const sync = () => {
        const monitors = app.get_monitors()
        for (const [m, entry] of mounted) {
            if (!monitors.includes(m)) {
                entry.windows.forEach((w) => w.destroy())
                entry.dispose()
                mounted.delete(m)
            }
        }
        for (const m of monitors) {
            if (mounted.has(m)) continue
            createRoot((dispose) => {
                const windows = [make(m)].flat()
                mounted.set(m, { windows, dispose })
            })
        }
    }
    sync()
    app.connect("notify::monitors", sync)
}

const HELP = `ags request <command>
  toggle|open|close <popup> [arg]   popups: sidebar overview media session wallpaper settings
  overview [query] | launcher | sidebar [notifications|calendar|wifi|bluetooth|audio|laptop]
  media | session | wallpaper [random|<path>] | ai | lock
  settings [theme|bar|panels|workspaces|shortcuts|power|programs|css|pc]
  power menu|lock|sleep|hibernate|logout|reboot|poweroff   screen on|off   caffeine [on|off]
  volume up|down|mute   mic mute   brightness up|down
  theme dark|light|toggle|undo   css on|off   preset gaming|saver|none   fan auto|max
  screenshot [region|screen]`

function handle(argv: string[]): string {
    const [cmd, a, b] = argv
    switch (cmd) {
        case "toggle":
        case "open":
        case "close": {
            if (a === "ai") return (toggleAi(), "ok")
            if (!a || !isPopup(a)) return `unknown popup "${a}"`
            if (cmd === "toggle") togglePopup(a, b)
            else if (cmd === "open") openPopup(a, b)
            else closePopup(a)
            return "ok"
        }
        case "overview":
            togglePopup("overview", argv.slice(1).join(" ") || undefined)
            return "ok"
        case "launcher":
            togglePopup("overview", "search")
            return "ok"
        case "sidebar":
        case "media":
        case "session":
        case "settings":
            togglePopup(cmd, a)
            return "ok"
        case "wallpaper":
            if (a === "random") randomWallpaper()
            else if (a) setWallpaper(a)
            else togglePopup("wallpaper")
            return "ok"
        case "ai":
            toggleAi()
            return "ok"
        case "lock":
            lock()
            return "ok"
        case "power":
            return runPower(a) ? "ok" : `unknown action "${a}"`
        case "button":
            pressed(a)
            return "ok"
        case "screen":
            setScreen(a !== "off")
            return "ok"
        case "caffeine":
            setCaffeineEnabled(a ? a === "on" : !caffeine.peek())
            return "ok"
        case "close-all":
            closeAllPopups()
            return "ok"
        case "volume": {
            const s = status.speaker.peek()
            if (a === "up") status.changeVolume(s, 0.05)
            else if (a === "down") status.changeVolume(s, -0.05)
            else if (a === "mute") status.toggleMute(s)
            return "ok"
        }
        case "mic":
            status.toggleMute(status.microphone.peek())
            return "ok"
        case "brightness":
            setBrightness(brightness.peek() + (a === "down" ? -0.05 : 0.05))
            return "ok"
        case "theme":
            if (a === "undo") return undoLook() ? "ok" : "nothing to undo"
            if (a === "dark" || a === "light") setMode(a)
            else toggleMode()
            return "ok"
        case "css":
            settings.css.enabled.set(a !== "off")
            return "ok"
        case "preset":
            applyPreset((a ?? "none") as Preset)
            return "ok"
        case "fan":
            return setFan((a ?? "auto") as FanMode) ? "ok" : "fan control not writable (install the udev rule)"
        case "screenshot":
            screenshot(a === "screen" ? "screen" : "region")
            return "ok"
        default:
            return HELP
    }
}

app.start({
    instanceName: "ags",
    main() {
        // `ags run` preloads gtk4-layer-shell into this process; don't pass it on to launched apps.
        GLib.unsetenv("LD_PRELOAD")
        GLib.unsetenv("GDK_WAYLAND_DISABLE")
        initTheme(style)
        initCss()
        restorePreset()
        initShortcuts()
        initTasks()
        initPower()
        initIdle()
        restoreWallpaper()

        perMonitor(
            (m) =>
                [
                    <Bar gdkmonitor={m} edge="top" />,
                    <Bar gdkmonitor={m} edge="bottom" />,
                    ...Corners({ gdkmonitor: m }),
                ] as Gtk.Window[],
        )

        Osd()
        NotificationPopups()
        Sidebar()
        MediaPopup()
        Session()
        WallpaperPicker()
        Overview()
        Settings()
        restoreLock()
    },
    requestHandler(argv, respond) {
        try {
            respond(handle(argv))
        } catch (e) {
            respond(`error: ${e}`)
        }
    },
})
