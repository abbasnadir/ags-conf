// Files that websites save. A page can start that by itself, so the shell always says what was saved.
import GLib from "gi://GLib"
import { ensureDir, exists, HOME } from "../../../shared/lib/util"
import { notify } from "../../../shared/services/desktop/notifications"
import { domainOf } from "./config"
import { WebKitNS } from "./webkit"

/** Without signs that make "x.desktop" look like "x.pdf", and not hidden */
function cleanName(name: string) {
    const clean = name.replace(/[/\\\p{Cc}\p{Cf}]/gu, "").replace(/^[.\s]+/, "").trim() || "download"
    return clean.length > 120 ? `${clean.slice(0, 80)}…${clean.slice(-30)}` : clean
}

function freePath(folder: string, name: string) {
    const [, stem, type] = name.match(/^(.+?)((?:\.tar)?\.[^.\s]{1,10})?$/) ?? [, name, ""]
    let path = `${folder}/${name}`
    for (let n = 2; exists(path); n++) path = `${folder}/${stem} (${n})${type ?? ""}`
    return path
}

export function watchDownloads(session: InstanceType<WebKitNS["NetworkSession"]>) {
    session.connect("download-started", (_, download) => {
        const from = domainOf(download.get_web_view()?.uri ?? "") || "a website"
        let failed = false
        download.connect("decide-destination", (_d, suggested) => {
            const folder = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD) ?? `${HOME}/Downloads`
            ensureDir(folder)
            download.set_destination(freePath(folder, cleanName(suggested)))
            return true
        })
        const name = () => GLib.path_get_basename(download.get_destination() ?? "")
        download.connect("failed", () => {
            failed = true
            notify("A file could not be saved", `${name()} from ${from}`)
        })
        download.connect("finished", () => {
            if (!failed) notify("Saved in your downloads", `${name()} from ${from}`)
        })
    })
}
