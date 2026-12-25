// Installed apps, and starting them.
import AstalApps from "gi://AstalApps"
import Gio from "gi://Gio"
import type GioUnix from "gi://GioUnix"
import { runTool } from "./tools"
import { debounce } from "./util"

let apps: AstalApps.Apps | null = null
let monitor: Gio.AppInfoMonitor | null = null
const listeners = new Set<() => void>()

/** Shared app list, reloaded when a .desktop file is added, changed or removed. */
export function getApps() {
    if (!apps) {
        apps = new AstalApps.Apps()
        monitor = Gio.AppInfoMonitor.get()
        const reload = debounce(500, () => {
            apps!.reload()
            listeners.forEach((fn) => fn())
        })
        monitor.connect("changed", reload)
    }
    return apps
}

export function onAppsChanged(fn: () => void) {
    listeners.add(fn)
}

/** First word of the Exec line without its directory, e.g. "/usr/bin/foo %U" -> "foo". */
export function appBinary(app: AstalApps.Application) {
    return (app.executable ?? "").trim().split(/\s+/)[0].replace(/^"|"$/g, "").split("/").pop() ?? ""
}

export function launchApp(app: AstalApps.Application) {
    const info = app.app as unknown as GioUnix.DesktopAppInfo
    if (info.get_boolean("Terminal")) {
        // GIO only knows a few terminals, so start these ourselves.
        const cmd = (info.get_commandline() ?? app.executable).replace(/%[a-zA-Z]/g, "").trim()
        runTool("terminal", { cmd })
        app.frequency++
        return
    }
    app.launch()
}
