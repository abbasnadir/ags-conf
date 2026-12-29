// hyprlock locks the screen. Without it locking is off, and everything that belongs to it is hidden.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "gnim"
import { which } from "../../lib/util"

const [canLock, setCanLock] = createState(which("hyprlock"))
export { canLock }

export function checkCanLock() {
    setCanLock(which("hyprlock"))
    return canLock.peek()
}

const monitors: Gio.FileMonitor[] = []

/** Notices when it is installed or removed. */
function watch(dir: string) {
    try {
        const monitor = Gio.File.new_for_path(`${dir}/hyprlock`).monitor_file(Gio.FileMonitorFlags.NONE, null)
        monitor.connect("changed", checkCanLock)
        // Only a list that a function uses is kept, and without it the monitor stops.
        monitors.push(monitor)
    } catch (e) {
        console.error(`${dir} can't be watched:`, e)
    }
}
for (const dir of new Set((GLib.getenv("PATH") ?? "").split(":"))) if (dir && GLib.file_test(dir, GLib.FileTest.IS_DIR)) watch(dir)
