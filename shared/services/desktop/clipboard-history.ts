// Forgetting what was copied when you log out, for Customize > Power. cliphist would keep it on the disk.
import GLib from "gi://GLib"
import { readText, sh, which, writeText } from "../../lib/util"
import { settings } from "../../settings/options"

export const hasHistory = which("cliphist")

export async function forgetCopied() {
    if (hasHistory && settings.forgetCopied.peek()) await sh(["timeout", "3", "cliphist", "wipe"])
}

/** The PC can also go off without the shell, so the first start after a login does it too. */
export function initClipboardHistory() {
    const file = `${GLib.get_user_runtime_dir()}/ags-shell.session`
    const session = GLib.getenv("HYPRLAND_INSTANCE_SIGNATURE") ?? ""
    if (readText(file) === session) return
    writeText(file, session)
    forgetCopied()
}
