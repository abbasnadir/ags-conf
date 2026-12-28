// List of chatbots.
import { Gtk } from "ags/gtk4"
import { Accessor, For, With } from "gnim"
import Pango from "gi://Pango"
import { animated } from "../../../shared/settings/animations"
import { Icon } from "../../../shared/ui/Icon"
import { allowSite, config, domainOf, normalizeUrl, WebProvider } from "./config"
import { deleteFavicon, favicons, fetchFavicon } from "./favicons"

/** The list that slides in from the left: pick a chatbot, add one or remove one. */
export function ChatbotList({
    open,
    address,
    providers,
    onChange,
    onPick,
}: {
    $type?: string
    open: Accessor<boolean>
    address: Accessor<string>
    providers: Accessor<WebProvider[]>
    onChange: (list: WebProvider[]) => void
    onPick: (url: string) => void
}) {
    const addProvider = (name: string, url: string) => {
        const clean = normalizeUrl(url)
        name = name.trim()
        if (!name || !clean) return false
        allowSite(clean)
        onChange([...config.providers, { name, badge: name.charAt(0).toUpperCase(), url: clean }])
        fetchFavicon(clean)
        return true
    }

    const removeProvider = (provider: WebProvider) => {
        onChange(config.providers.filter((p) => p !== provider))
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
        <revealer
            halign={Gtk.Align.START}
            valign={Gtk.Align.FILL}
            transitionType={Gtk.RevealerTransitionType.SLIDE_RIGHT}
            transitionDuration={animated(180)}
            revealChild={open}
            canTarget={open}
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
                                        onClicked={() => onPick(p.url)}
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
                                            <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
                                                <label label={p.name} halign={Gtk.Align.START} ellipsize={Pango.EllipsizeMode.END} />
                                                <label class="ai-web-domain" label={domainOf(p.url)} halign={Gtk.Align.START} ellipsize={Pango.EllipsizeMode.START} />
                                            </box>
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
    )
}
