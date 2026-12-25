import app from "ags/gtk4/app"
import { Gdk, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createRoot } from "gnim"
import style from "./styles/main.scss"
import { screenshot } from "./shared/services/desktop/screenshot"
import { initShortcuts } from "./shared/services/desktop/shortcuts"
import { initTasks } from "./shared/services/desktop/tasks"
import { changeVolume, microphone, speaker, toggleMute } from "./shared/services/devices/audio"
import { brightness, setBrightness } from "./shared/services/devices/brightness"
import { FanMode, setFan } from "./shared/services/devices/fans"
import { initCss } from "./shared/services/look/custom-css"
import { undoLook } from "./shared/services/look/saved-themes"
import { initTheme, setMode, toggleMode } from "./shared/services/look/theme"
import { randomWallpaper, restoreWallpaper, setWallpaper } from "./shared/services/look/wallpaper"
import { closeAllPopups, closePopup, isPopup, openPopup, togglePopup } from "./shared/services/popups"
import { runPower, setScreen } from "./shared/services/power/actions"
import { initPower, pressed } from "./shared/services/power/buttons"
import { caffeine, setCaffeineEnabled } from "./shared/services/power/caffeine"
import { initIdle } from "./shared/services/power/idle"
import { applyPreset, Preset, restorePreset } from "./shared/services/power/presets"
import { lock, toggleAi } from "./shared/services/windows"
import { settings } from "./shared/settings/options"
import Bar from "./widget/bar/Bar"
import Corners from "./widget/corners/Corners"
import { restoreLock } from "./widget/lock/Lock"
import MediaPopup from "./widget/media/MediaPopup"
import NotificationPopups from "./widget/notifications/Popups"
import Osd from "./widget/osd/Osd"
import Overview from "./widget/overview/Overview"
import Session from "./widget/session/Session"
import Settings from "./widget/settings/Settings"
import Sidebar from "./widget/sidebar/Sidebar"
import WallpaperPicker from "./widget/wallpaper/WallpaperPicker"
import "./widget/ai/AiPanel"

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
            const s = speaker.peek()
            if (a === "up") changeVolume(s, 0.05)
            else if (a === "down") changeVolume(s, -0.05)
            else if (a === "mute") toggleMute(s)
            return "ok"
        }
        case "mic":
            toggleMute(microphone.peek())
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
