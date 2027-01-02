// Starts the shell. Everything it does lives in the folders: bar/, sidebar/, windows/ and shared/.
// Where to find what: README.md and docs/architecture.md
import app from "ags/gtk4/app"
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import style from "./styles/main.scss"
import Bar from "./bar/Bar"
import { handleCommand } from "./commands"
import { initPairing } from "./shared/services/devices/bluetooth-pairing"
import { initPortal } from "./shared/services/devices/portal"
import { initClipboardHistory } from "./shared/services/desktop/clipboard-history"
import { initFileMistakes } from "./shared/services/desktop/file-mistakes"
import { initSharedShortcuts } from "./shared/services/desktop/shortcuts/shared-shortcuts"
import { initShortcuts } from "./shared/services/desktop/shortcuts/shortcuts"
import { initTasks } from "./shared/services/desktop/tasks"
import { initToCheck } from "./shared/services/desktop/to-check"
import { initCss } from "./shared/services/look/css/custom-css"
import { initFonts } from "./shared/services/look/fonts/fonts"
import { initSystemFonts } from "./shared/services/look/fonts/system-fonts"
import { initHyprlandAnimations } from "./shared/services/look/hyprland-animations"
import { initLoginLook } from "./shared/services/look/login-look"
import { initPictures } from "./shared/services/look/pictures"
import { initTheme } from "./shared/services/look/theme"
import { initThemes } from "./shared/services/look/themes/theme-files"
import { initThemeInUse } from "./shared/services/look/themes/theme-in-use"
import { initWallpaper } from "./shared/services/look/wallpaper"
import { initPower } from "./shared/services/power/buttons"
import { initIdle } from "./shared/services/power/idle"
import { restorePreset } from "./shared/services/power/presets"
import { perMonitor } from "./shared/ui/per-monitor"
import Sidebar from "./sidebar/Sidebar"
import { initAi } from "./windows/ai/AiPanel"
import Corners from "./windows/corners/Corners"
import { initLock, LockBars } from "./windows/lock"
import { restoreLock } from "./windows/lock/lock"
import MediaPopup from "./windows/media/MediaPopup"
import NotificationPopups from "./windows/notifications/NotificationPopups"
import Osd from "./windows/osd/Osd"
import Overview from "./windows/overview/Overview"
import Session from "./windows/session/Session"
import Settings from "./windows/settings/Settings"
import Shortcuts from "./windows/shortcuts/Shortcuts"
import WallpaperPicker from "./windows/wallpaper/WallpaperPicker"

function startServices() {
    initLock()
    initAi()
    // The theme in use decides what all others find in the settings.
    initThemes()
    initThemeInUse()
    initTheme(style)
    initFonts()
    initSystemFonts()
    initCss()
    initHyprlandAnimations()
    restorePreset()
    initShortcuts()
        .then(initSharedShortcuts)
        .finally(initToCheck)
    initFileMistakes()
    initTasks()
    initClipboardHistory()
    initPortal()
    initPairing()
    initPower()
    initIdle()
    initWallpaper()
    initPictures()
    initLoginLook()
}

function createWindows() {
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
    Shortcuts()
    LockBars()
}

app.start({
    instanceName: "ags",
    main() {
        // `ags run` preloads gtk4-layer-shell into this process; don't pass it on to launched apps.
        GLib.unsetenv("LD_PRELOAD")
        GLib.unsetenv("GDK_WAYLAND_DISABLE")
        startServices()
        createWindows()
        // Last, so that the lock screen of a crashed shell comes back above everything else.
        restoreLock()
    },
    requestHandler: (argv, respond) => respond(handleCommand(argv)),
})
