// The browser itself.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { openLink } from "../../../shared/lib/tools"
import { CACHE_DIR, DATA_DIR } from "./config"
import { watchDownloads } from "./downloads"
import { askPermission, forgetQuestions } from "./permissions"
import { WebKitNS, WebView } from "./webkit"

const USER_AGENT =
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15"

export function createWebView(W: WebKitNS): WebView {
    // NetworkSession handles DOM storage, service workers and cache in these dirs.
    const session = W.NetworkSession.new(DATA_DIR, CACHE_DIR)
    session
        .get_cookie_manager()
        .set_persistent_storage(`${DATA_DIR}/cookies.sqlite`, W.CookiePersistentStorage.SQLITE)

    watchDownloads(session)

    const settings = new W.Settings()
    settings.enable_webrtc = true
    settings.enable_developer_extras = true
    // Copy buttons and Ctrl+V work without this, and pages have to ask before reading the clipboard.
    settings.javascript_can_access_clipboard = false
    // A Linux Safari UA: claiming macOS makes sites expect Cmd+V and breaks Ctrl+V.
    settings.user_agent = USER_AGENT

    const view = new W.WebView({ network_session: session, settings } as any)
    view.hexpand = true
    view.vexpand = true

    view.connect("permission-request", (_v, request) => {
        askPermission(W, view, request)
        return true
    })
    view.connect("load-changed", (_v, event) => {
        if (event === W.LoadEvent.STARTED) forgetQuestions()
    })

    // Links that want a new window go to the default browser.
    view.connect("create", (_v, action) => {
        const uri = action.get_request().get_uri()
        if (uri) openLink(uri)
        return null as any
    })

    let lastCrash = 0
    view.connect("web-process-terminated", (_v, reason) => {
        if (reason === W.WebProcessTerminationReason.TERMINATED_BY_API) return
        const now = GLib.get_monotonic_time()
        const again = lastCrash > 0 && now - lastCrash < 30_000_000
        lastCrash = now
        if (!again) GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => (view.reload(), GLib.SOURCE_REMOVE))
    })

    // WebKit's own dialogs trigger a Wayland protocol error (71) on layer-shell surfaces. A page can ask as often as it likes.
    let asking = false
    const once = (cancel: () => void, ask: (done: () => void) => void) => {
        if (asking) return cancel()
        asking = true
        ask(() => (asking = false))
    }
    view.connect("print", (_v, operation) => {
        once(
            () => {},
            (done) =>
                new Gtk.PrintDialog().setup(null, null, (dialog, res) => {
                    done()
                    try {
                        const setup = dialog!.setup_finish(res)
                        operation.set_print_settings(setup.get_print_settings())
                        operation.set_page_setup(setup.get_page_setup())
                        operation.print()
                    } catch {
                        // cancelled
                    }
                }),
        )
        return true
    })
    view.connect("run-color-chooser", (_v, request) => {
        once(
            () => request.cancel(),
            (done) =>
                new Gtk.ColorDialog().choose_rgba(null, request.get_rgba(), null, (dialog, res) => {
                    done()
                    try {
                        request.set_rgba(dialog!.choose_rgba_finish(res)!)
                        request.finish()
                    } catch {
                        request.cancel()
                    }
                }),
        )
        return true
    })
    view.connect("run-file-chooser", (_v, request) => {
        const dialog = new Gtk.FileDialog()
        if (request.get_select_multiple()) {
            dialog.open_multiple(null, null, (d, res) => {
                try {
                    const files = d!.open_multiple_finish(res)
                    const paths: string[] = []
                    for (let i = 0; i < files.get_n_items(); i++) {
                        const path = (files.get_item(i) as Gio.File | null)?.get_path()
                        if (path) paths.push(path)
                    }
                    if (paths.length > 0) request.select_files(paths)
                    else request.cancel()
                } catch {
                    request.cancel()
                }
            })
        } else {
            dialog.open(null, null, (d, res) => {
                try {
                    const path = d!.open_finish(res)?.get_path()
                    if (path) request.select_files([path])
                    else request.cancel()
                } catch {
                    request.cancel()
                }
            })
        }
        return true
    })

    return view
}
