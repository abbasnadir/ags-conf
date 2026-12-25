// Windows that exist once per monitor, like the bars.
import app from "ags/gtk4/app"
import { Gdk, Gtk } from "ags/gtk4"
import { createRoot } from "gnim"

/** Create windows for every monitor and keep them in sync with hotplug. */
export function perMonitor(make: (m: Gdk.Monitor) => Gtk.Window | Gtk.Window[]) {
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
