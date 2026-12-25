import { execAsync } from "ags/process"
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import Soup from "gi://Soup?version=3.0"
import { createState, Accessor, For, With } from "gnim"
import { openLink } from "../../shared/lib/tools"
import { privateDir, which } from "../../shared/lib/util"
import { Icon } from "../../shared/ui/Icon"

type WebKitNS = typeof import("gi://WebKit?version=6.0").default
type WebView = InstanceType<WebKitNS["WebView"]>

// Same paths/format as the old AIChat widget (main branch) so logins and providers survive.
const DATA_DIR = `${GLib.get_user_data_dir()}/ags-ai-chat`
const CACHE_DIR = `${GLib.get_user_cache_dir()}/ags-ai-chat`
const CONFIG_PATH = `${DATA_DIR}/config.json`
const FAVICON_DIR = `${CACHE_DIR}/favicons`

const USER_AGENT =
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15"

interface WebProvider {
    name: string
    badge: string
    url: string
}

const DEFAULT_PROVIDERS: WebProvider[] = [
    { name: "ChatGPT", badge: "G", url: "https://chatgpt.com" },
    { name: "Gemini", badge: "Ge", url: "https://gemini.google.com/app" },
    { name: "Claude", badge: "C", url: "https://claude.ai/new" },
    { name: "Perplexity", badge: "P", url: "https://www.perplexity.ai" },
]

interface WebConfig {
    providers: WebProvider[]
    lastSelected: string
    windowWidth: number
    windowHeight: number
    [key: string]: unknown
}

function loadConfig(): WebConfig {
    const config: WebConfig = {
        providers: DEFAULT_PROVIDERS,
        lastSelected: "https://chatgpt.com",
        windowWidth: 450,
        windowHeight: 550,
    }
    try {
        const [ok, contents] = GLib.file_get_contents(CONFIG_PATH)
        if (ok) {
            const data = JSON.parse(new TextDecoder().decode(contents))
            Object.assign(config, data)
            if (!Array.isArray(config.providers)) config.providers = DEFAULT_PROVIDERS
        }
    } catch {
        // first run: defaults are written on the first change
    }
    return config
}

// Logins are in here.
privateDir(DATA_DIR)
privateDir(CACHE_DIR)

const config = loadConfig()

function saveConfig() {
    try {
        const bytes = new TextEncoder().encode(JSON.stringify(config, null, 2))
        Gio.File.new_for_path(CONFIG_PATH).replace_contents_bytes_async(
            new GLib.Bytes(bytes),
            null,
            false,
            Gio.FileCreateFlags.NONE,
            null,
            (file, res) => {
                try {
                    file!.replace_contents_finish(res)
                } catch (e) {
                    console.error("ai web: failed to save config:", e)
                }
            },
        )
    } catch (e) {
        console.error("ai web: failed to save config:", e)
    }
}

function normalizeUrl(value: string) {
    const url = value.trim()
    if (!url) return null
    if (/^[a-z][a-z\d+.-]*:\/\//i.test(url)) return /^https?:/i.test(url) ? url : null
    return `https://${url}`
}

const domainOf = (url: string) => url.replace(/^[a-z][a-z\d+.-]*:\/\//i, "").replace(/[/?#].*$/, "")
const faviconPath = (url: string) => `${FAVICON_DIR}/${domainOf(url)}.png`

// ---------------------------------------------------------------- favicons (async)

const [favicons, setFavicons] = createState<Record<string, string>>(
    Object.fromEntries(
        config.providers
            .map((p) => [domainOf(p.url), faviconPath(p.url)] as const)
            .filter(([, path]) => GLib.file_test(path, GLib.FileTest.EXISTS)),
    ),
)

let soup: Soup.Session | null = null
const inflight = new Set<string>()

function fetchFavicon(url: string) {
    const domain = domainOf(url)
    if (!domain || inflight.has(domain) || favicons.peek()[domain]) return
    const path = faviconPath(url)
    if (GLib.file_test(path, GLib.FileTest.EXISTS)) {
        setFavicons({ ...favicons.peek(), [domain]: path })
        return
    }
    const msg = Soup.Message.new("GET", `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`)
    if (!msg) return
    inflight.add(domain)
    soup ??= new Soup.Session({ timeout: 20 })
    soup.send_and_read_async(msg, GLib.PRIORITY_LOW, null, (s, res) => {
        try {
            const bytes = s!.send_and_read_finish(res)
            if (msg.status_code !== 200 || !bytes || bytes.get_size() === 0) throw new Error(`HTTP ${msg.status_code}`)
            GLib.mkdir_with_parents(FAVICON_DIR, 0o755)
            Gio.File.new_for_path(path).replace_contents_bytes_async(
                bytes,
                null,
                false,
                Gio.FileCreateFlags.NONE,
                null,
                (file, r) => {
                    inflight.delete(domain)
                    try {
                        file!.replace_contents_finish(r)
                        setFavicons({ ...favicons.peek(), [domain]: path })
                    } catch (e) {
                        console.error(`ai web: could not cache favicon for ${domain}:`, e)
                    }
                },
            )
        } catch (e) {
            inflight.delete(domain)
            console.warn(`ai web: favicon for ${domain} unavailable:`, e)
        }
    })
}

function deleteFavicon(url: string) {
    const domain = domainOf(url)
    if (config.providers.some((p) => domainOf(p.url) === domain)) return
    const { [domain]: _gone, ...rest } = favicons.peek()
    setFavicons(rest)
    Gio.File.new_for_path(faviconPath(url)).delete_async(GLib.PRIORITY_LOW, null, (f, res) => {
        try {
            f!.delete_finish(res)
        } catch {
            // never cached
        }
    })
}

// ---------------------------------------------------------------- permissions

interface Question {
    site: string
    what: string
    answer(allow: boolean): void
}

const [questions, setQuestions] = createState<Question[]>([])
/** Answers by site and permission, until the shell restarts */
const answers = new Map<string, boolean>()

const siteOf = (url: string) => url.match(/^https?:\/\/[^/?#]+/i)?.[0].toLowerCase() ?? ""

/** What a page wants, or null for things no chat needs. */
function describeRequest(W: WebKitNS, request: InstanceType<WebKitNS["PermissionRequest"]>): string | null {
    if (request instanceof W.UserMediaPermissionRequest) {
        if (W.user_media_permission_is_for_display_device(request)) return "see your screen"
        const devices = [request.is_for_video_device && "camera", request.is_for_audio_device && "microphone"]
        return `use your ${devices.filter(Boolean).join(" and ")}`
    }
    if (request instanceof W.ClipboardPermissionRequest) return "read what you copied"
    if (request instanceof W.GeolocationPermissionRequest) return "know where you are"
    if (request instanceof W.NotificationPermissionRequest) return "send notifications"
    if (request instanceof W.WebsiteDataAccessPermissionRequest) {
        return `share its login with ${request.get_requesting_domain()}`
    }
    return null
}

function askPermission(W: WebKitNS, view: WebView, request: InstanceType<WebKitNS["PermissionRequest"]>) {
    const site = siteOf(view.uri ?? "")
    // Names of cameras and microphones: only for sites that may use one.
    if (request instanceof W.DeviceInfoPermissionRequest) {
        const known = [...answers].some(([key, yes]) => yes && key.startsWith(`${site} use your`))
        return known ? request.allow() : request.deny()
    }
    const what = describeRequest(W, request)
    if (!site || !what) return request.deny()
    const key = `${site} ${what}`
    const before = answers.get(key)
    if (before !== undefined) return before ? request.allow() : request.deny()
    const question: Question = {
        site,
        what,
        answer(allow) {
            answers.set(key, allow)
            setQuestions(questions.peek().filter((q) => q !== question))
            if (allow) request.allow()
            else request.deny()
        },
    }
    setQuestions([...questions.peek(), question])
}

/** A new page: nobody waits for the old questions any more, and "no" can be asked again. */
function forgetQuestions() {
    for (const q of questions.peek()) q.answer(false)
    for (const [key, yes] of answers) if (!yes) answers.delete(key)
}

// ---------------------------------------------------------------- web view

let WebKit: WebKitNS | null | undefined

async function loadWebKit() {
    if (WebKit !== undefined) return WebKit
    try {
        WebKit = (await import("gi://WebKit?version=6.0")).default
    } catch (e) {
        console.error("ai web: WebKit is missing. Install webkitgtk-6.0", e)
        WebKit = null
    }
    return WebKit
}

/** WebKit runs pages in a sandbox and ends the whole shell when the system doesn't allow one. */
async function canSandbox() {
    if (!which("bwrap")) return true
    try {
        await execAsync(["bwrap", "--unshare-user", "--ro-bind", "/", "/", "true"])
        return true
    } catch (e) {
        console.error("ai web: no sandbox:", e)
        return false
    }
}

function createWebView(W: WebKitNS): WebView {
    // NetworkSession handles DOM storage, service workers and cache in these dirs.
    const session = W.NetworkSession.new(DATA_DIR, CACHE_DIR)
    session
        .get_cookie_manager()
        .set_persistent_storage(`${DATA_DIR}/cookies.sqlite`, W.CookiePersistentStorage.SQLITE)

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

    // WebKit's own chooser triggers a Wayland protocol error (71) on layer-shell surfaces.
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

// ---------------------------------------------------------------- UI

export default function WebChat({ active }: { active: Accessor<boolean> }) {
    const [providers, setProviders] = createState<WebProvider[]>(config.providers)
    const [sidebarOpen, setSidebarOpen] = createState(false)
    const [address, setAddress] = createState(config.lastSelected)
    const [canGoBack, setCanGoBack] = createState(false)
    const [loading, setLoading] = createState(false)
    const [status, setStatus] = createState("Starting browser…")

    let view: WebView | null = null
    let scroller: Gtk.ScrolledWindow
    let progress: Gtk.Box
    let progressTrack: Gtk.Box
    let starting = false

    const updateProgress = () => {
        if (!view || !view.is_loading) return
        const w = progressTrack.get_width()
        progress.set_size_request(Math.round(w * view.estimated_load_progress), -1)
    }

    const ensureView = async () => {
        if (view || starting) return
        starting = true
        const W = await loadWebKit()
        if (!W) {
            setStatus("WebKit (webkitgtk-6.0) is not installed")
            starting = false
            return
        }
        if (!(await canSandbox())) {
            setStatus("This system blocks the sandbox web pages run in, see the README")
            starting = false
            return
        }
        view = createWebView(W)
        const v = view
        const syncHeader = () => {
            setAddress(v.uri ?? "")
            setCanGoBack(v.can_go_back())
        }
        v.connect("notify::uri", syncHeader)
        v.connect("notify::can-go-back", syncHeader)
        v.connect("load-changed", syncHeader)
        v.connect("notify::estimated-load-progress", updateProgress)
        v.connect("notify::is-loading", () => {
            setLoading(v.is_loading)
            if (v.is_loading) updateProgress()
        })
        v.visible = active.peek()
        scroller.set_child(v)
        v.load_uri(config.lastSelected)
        for (const p of config.providers) fetchFavicon(p.url)
        starting = false
    }

    const syncActive = () => {
        const on = active.peek()
        if (on) ensureView()
        // Hidden WebViews stop rendering and animating: idle CPU drops to ~0.
        if (view) view.visible = on
    }

    const openChat = (value: string) => {
        const url = normalizeUrl(value)
        if (!url) return
        setSidebarOpen(false)
        setAddress(url)
        config.lastSelected = url
        saveConfig()
        view?.load_uri(url)
    }

    const commitProviders = (list: WebProvider[]) => {
        config.providers = list
        setProviders(list)
        saveConfig()
    }

    const addProvider = (name: string, url: string) => {
        const clean = normalizeUrl(url)
        name = name.trim()
        if (!name || !clean) return false
        commitProviders([...config.providers, { name, badge: name.charAt(0).toUpperCase(), url: clean }])
        fetchFavicon(clean)
        return true
    }

    const removeProvider = (provider: WebProvider) => {
        commitProviders(config.providers.filter((p) => p !== provider))
        deleteFavicon(provider.url)
    }

    let nameEntry: Gtk.Entry
    let urlEntry: Gtk.Entry
    const submitNew = () => {
        if (addProvider(nameEntry.text, urlEntry.text)) {
            nameEntry.text = ""
            urlEntry.text = ""
        }
    }

    return (
        <box
            class="ai-web"
            orientation={Gtk.Orientation.VERTICAL}
            vexpand
            hexpand
            $={() => {
                active.subscribe(syncActive)
                GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                    syncActive()
                    return GLib.SOURCE_REMOVE
                })
            }}
        >
            <box class="ai-web-toolbar" spacing={4}>
                <button
                    class="icon-button small"
                    tooltipText="Back"
                    sensitive={canGoBack}
                    onClicked={() => view?.can_go_back() && view.go_back()}
                >
                    <Icon name="arrow_back" size={18} />
                </button>
                <button
                    class={sidebarOpen((o) => `icon-button small ${o ? "active" : ""}`)}
                    tooltipText="Choose another chatbot"
                    onClicked={() => setSidebarOpen(!sidebarOpen.peek())}
                >
                    <Icon name="list" size={18} />
                </button>
                <box class="ai-web-address" hexpand>
                    <Icon name="public" size={14} />
                    <label
                        label={address((a) => a.replace(/^https?:\/\//, ""))}
                        tooltipText={address}
                        ellipsize={3}
                        widthChars={1}
                        hexpand
                        xalign={0}
                    />
                </box>
                <button class="icon-button small" tooltipText="Reload" onClicked={() => view?.reload()}>
                    <Icon name="refresh" size={18} />
                </button>
                <button
                    class="icon-button small"
                    tooltipText="Open in browser"
                    onClicked={() => {
                        const uri = view?.uri ?? address.peek()
                        if (uri) openLink(uri)
                    }}
                >
                    <Icon name="open_in_new" size={18} />
                </button>
            </box>

            <box
                class="ai-laser-track"
                hexpand
                $={(self) => {
                    progressTrack = self
                }}
            >
                <box
                    class="ai-laser-progress"
                    halign={Gtk.Align.CENTER}
                    visible={loading}
                    $={(self) => (progress = self)}
                />
            </box>

            <box visible={questions((q) => q.length > 0)}>
                <box class="ai-web-ask" orientation={Gtk.Orientation.VERTICAL} spacing={8} hexpand>
                    <label
                        label={questions(([q]) => (q ? `${q.site.replace(/^https?:\/\//, "")} wants to ${q.what}` : ""))}
                        wrap
                        xalign={0}
                    />
                    <box spacing={6} halign={Gtk.Align.END}>
                        <button class="pill-button" onClicked={() => questions.peek()[0]?.answer(false)}>
                            <label label="Don't allow" />
                        </button>
                        <button class="pill-button primary" onClicked={() => questions.peek()[0]?.answer(true)}>
                            <label label="Allow" />
                        </button>
                    </box>
                </box>
            </box>

            <overlay class="ai-web-content" hexpand vexpand>
                <scrolledwindow
                    class="ai-web-scroll"
                    hexpand
                    vexpand
                    minContentWidth={100}
                    minContentHeight={100}
                    propagateNaturalWidth={false}
                    propagateNaturalHeight={false}
                    $={(self) => (scroller = self)}
                >
                    <box class="ai-web-placeholder" orientation={Gtk.Orientation.VERTICAL} spacing={8} valign={Gtk.Align.CENTER}>
                        <Icon name="public" size={40} class="dim" />
                        <label class="dim" label={status} wrap justify={Gtk.Justification.CENTER} />
                    </box>
                </scrolledwindow>

                <revealer
                    $type="overlay"
                    halign={Gtk.Align.START}
                    valign={Gtk.Align.FILL}
                    transitionType={Gtk.RevealerTransitionType.SLIDE_RIGHT}
                    transitionDuration={180}
                    revealChild={sidebarOpen}
                    canTarget={sidebarOpen}
                >
                    <box class="ai-web-sidebar" orientation={Gtk.Orientation.VERTICAL} spacing={10} widthRequest={260}>
                        <label class="ai-web-sidebar-title" label="Chatbots" halign={Gtk.Align.START} />
                        <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                            <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                                <For each={providers}>
                                    {(p: WebProvider) => (
                                        <box class="ai-web-provider-row" spacing={4}>
                                            <button
                                                class={address((a) =>
                                                    `ai-web-provider ${domainOf(a) === domainOf(p.url) ? "active" : ""}`,
                                                )}
                                                hexpand
                                                tooltipText={`Open ${p.name}`}
                                                onClicked={() => openChat(p.url)}
                                            >
                                                <box spacing={12}>
                                                    <box>
                                                        <With value={favicons((m) => m[domainOf(p.url)] ?? "")}>
                                                            {(path: string) =>
                                                                path ? (
                                                                    <image class="ai-web-favicon" file={path} pixelSize={24} />
                                                                ) : (
                                                                    <label class="ai-web-badge" label={p.badge || p.name.charAt(0)} />
                                                                )
                                                            }
                                                        </With>
                                                    </box>
                                                    <label label={p.name} halign={Gtk.Align.START} hexpand ellipsize={3} />
                                                </box>
                                            </button>
                                            <button
                                                class="icon-button small ai-web-remove"
                                                tooltipText="Remove"
                                                valign={Gtk.Align.CENTER}
                                                onClicked={() => removeProvider(p)}
                                            >
                                                <Icon name="delete" size={16} />
                                            </button>
                                        </box>
                                    )}
                                </For>
                            </box>
                        </scrolledwindow>
                        <box class="ai-web-add" orientation={Gtk.Orientation.VERTICAL} spacing={6}>
                            <label class="section-label" label="Add chatbot" halign={Gtk.Align.START} />
                            <entry class="ai-entry" placeholderText="Name" $={(self) => (nameEntry = self)} onActivate={() => urlEntry.grab_focus()} />
                            <entry class="ai-entry" placeholderText="URL" $={(self) => (urlEntry = self)} onActivate={submitNew} />
                            <button class="pill-button primary" onClicked={submitNew}>
                                <box spacing={6} halign={Gtk.Align.CENTER}>
                                    <Icon name="add" size={16} />
                                    <label label="Add" />
                                </box>
                            </button>
                        </box>
                    </box>
                </revealer>
            </overlay>
        </box>
    )
}
