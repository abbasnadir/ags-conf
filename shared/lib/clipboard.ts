// Copying text.
import Gio from "gi://Gio"

export function copyToClipboard(text: string) {
    try {
        const proc = Gio.Subprocess.new(["wl-copy"], Gio.SubprocessFlags.STDIN_PIPE)
        proc.communicate_utf8_async(text, null, (p, res) => {
            try {
                p!.communicate_utf8_finish(res)
            } catch (e) {
                console.error("ai: wl-copy failed:", e)
            }
        })
    } catch (e) {
        console.error("ai: wl-copy failed:", e)
    }
}
