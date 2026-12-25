// Web tab: chatbot websites in a small browser.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { Accessor, createState } from "gnim"
import { openLink } from "../../../shared/lib/tools"
import { Icon } from "../../../shared/ui/Icon"
import { ChatbotList } from "./ChatbotList"
import { PermissionBar } from "./PermissionBar"
import { config, normalizeUrl, saveConfig } from "./config"
import { fetchFavicon } from "./favicons"
import { fitPages } from "./fit"
import { createWebView } from "./web-view"
import { canSandbox, loadWebKit, WebView } from "./webkit"

export default function WebChat({ active }: { active: Accessor<boolean> }) {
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
    let refit = () => {}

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
            setStatus("This system blocks the sandbox web pages run in, see docs/troubleshooting.md")
            starting = false
            return
        }
        view = createWebView(W)
        const v = view
        refit = fitPages(W, v)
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
                        maxWidthChars={1}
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

            <PermissionBar />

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
                <drawingarea $type="overlay" canTarget={false} onResize={() => refit()} />
                <ChatbotList $type="overlay" open={sidebarOpen} address={address} onPick={openChat} />
            </overlay>
        </box>
    )
}
