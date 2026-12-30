// Web tab: chatbot websites in a small browser.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import { Accessor, createComputed, createState } from "gnim"
import { withoutCustomCss } from "../../../shared/lib/questions"
import { openLink } from "../../../shared/lib/tools"
import { Icon } from "../../../shared/ui/Icon"
import { ChatbotList } from "./ChatbotList"
import { PermissionBar } from "./PermissionBar"
import { allowSite, config, domainOf, isSiteAllowed, normalizeUrl, saveConfig, WebProvider } from "./config"
import { fetchFavicon } from "./favicons"
import { fitPages } from "./fit"
import { NewSite } from "./NewSite"
import { createWebView } from "./web-view"
import { canSandbox, loadWebKit, WebView } from "./webkit"

/** Not encrypted, so others in the network could read it */
const isReadable = (url: string) => /^http:\/\/(?!localhost|127\.|\[::1\])/i.test(url)

export default function WebChat({ active }: { active: Accessor<boolean> }) {
    const [sidebarOpen, setSidebarOpen] = createState(false)
    const [address, setAddress] = createState(config.lastSelected)
    const [canGoBack, setCanGoBack] = createState(false)
    const [loading, setLoading] = createState(false)
    const [status, setStatus] = createState("Starting browser…")
    const [asked, setAsked] = createState("")
    const [providers, setProviders] = createState(config.providers)
    // A link can lead to a page that only looks like the chatbot. The address is the only way to notice.
    const elsewhere = createComputed(() => address() !== "" && !isSiteAllowed(address()))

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
        if (!isSiteAllowed(config.lastSelected)) {
            setStatus("Choose a chatbot")
            return setAsked(config.lastSelected)
        }
        setStatus("Starting browser…")
        starting = true
        const W = await loadWebKit()
        if (!W) {
            setStatus("Install WebKit (webkitgtk-6.0) to use the Web tab.")
            starting = false
            return
        }
        if (!(await canSandbox())) {
            setStatus("Your system blocks the sandbox that protects you from web pages. You can find help in docs/troubleshooting.md.")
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
        for (const p of config.providers) if (isSiteAllowed(p.url)) fetchFavicon(p.url)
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
        if (!isSiteAllowed(url)) return setAsked(url)
        setAsked("")
        setAddress(url)
        config.lastSelected = url
        saveConfig()
        if (view) view.load_uri(url)
        else ensureView()
    }

    const changeProviders = (list: WebProvider[]) => {
        config.providers = list
        setProviders(list)
        saveConfig()
    }

    const allow = () => {
        const url = asked.peek()
        allowSite(url)
        fetchFavicon(url)
        openChat(url)
    }

    const refuse = () => {
        const domain = domainOf(asked.peek())
        changeProviders(config.providers.filter((p) => domainOf(p.url) !== domain))
        setAsked("")
        if (domainOf(config.lastSelected) !== domain) return
        config.lastSelected = config.providers.find((p) => isSiteAllowed(p.url))?.url ?? "https://chatgpt.com"
        setAddress(config.lastSelected)
        saveConfig()
        ensureView()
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
                <box class={elsewhere((e) => `ai-web-address ${e ? "other-site" : ""}`)} hexpand>
                    <Icon name={address((a) => (isReadable(a) ? "no_encryption" : "public"))} size={14} />
                    <label
                        label={address(domainOf)}
                        tooltipText={address((a) => (isReadable(a) ? `${a}\nThis page isn't encrypted. Others in your network can read and change what you see and type.` : a))}
                        ellipsize={Pango.EllipsizeMode.START}
                        widthChars={1}
                        maxWidthChars={1}
                        hexpand
                        xalign={0}
                    />
                    <label
                        class="other-site-hint"
                        label="Other site"
                        tooltipText="This isn't one of your chatbots. Check the address before you type a password."
                        visible={elsewhere}
                        $={withoutCustomCss}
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
            <NewSite url={asked} onOpen={allow} onRemove={refuse} />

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
                <ChatbotList $type="overlay" open={sidebarOpen} address={address} providers={providers} onChange={changeProviders} onPick={openChat} />
            </overlay>
        </box>
    )
}
