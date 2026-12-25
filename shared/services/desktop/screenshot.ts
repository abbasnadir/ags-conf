// Screenshots and the color picker.
import GLib from "gi://GLib"
import { runTool } from "../../lib/tools"
import { exists, sh } from "../../lib/util"

export function screenshot(mode: "region" | "screen" = "region") {
    const dir = `${GLib.get_home_dir()}/Pictures/Screenshots`
    GLib.mkdir_with_parents(dir, 0o755)
    const output = `${dir}/${GLib.DateTime.new_now_local().format("%Y-%m-%d_%H-%M-%S")}.png`
    const file = `${GLib.get_user_runtime_dir()}/ags-screenshot.png`
    // small delay so the popup that triggered this is gone before the capture
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
        GLib.unlink(file)
        runTool("screenshot", { mode, file }).then(() => {
            // no file means the selection was cancelled
            if (exists(file)) runTool("editor", { file, output })
        })
        return GLib.SOURCE_REMOVE
    })
}

export function colorPicker() {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
        runTool("picker").then((out) => {
            const color = out.trim().split("\n").pop()
            if (color) sh(["wl-copy", color])
        })
        return GLib.SOURCE_REMOVE
    })
}
