import app from "ags/gtk4/app"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import { createBinding, createComputed, createState, For, With, onCleanup } from "gnim"
import GLib from "gi://GLib"
import AstalMpris from "gi://AstalMpris"
import AstalHyprland from "gi://AstalHyprland"
import Workspaces from "./Workspaces"
import Tray from "./Tray"
import { Icon, appIcon, gicon } from "../../lib/icons"
import { hypr } from "../../lib/hypr"
import { BarModule, settings } from "../../lib/settings"
import { togglePopup, popupOpen } from "../../lib/popup"
import { ellipsize } from "../../lib/util"
import * as status from "../../services/status"
import { notifications, dnd } from "../../services/notifications"
import { caffeine, nightLight, preset } from "../../services/system"
import { fanMode, powerProfiles } from "../../services/laptop"
import { activePlayer } from "../media/players"
import { toggleAi } from "../ai/AiPanel"
import { Edge, hasBar, slotModules } from "./layout"

function onScroll(widget: Gtk.Widget, fn: (dy: number) => void) {
    const scroll = new Gtk.EventControllerScroll({
        flags: Gtk.EventControllerScrollFlags.VERTICAL | Gtk.EventControllerScrollFlags.DISCRETE,
    })
    scroll.connect("scroll", (_, __, dy) => {
        fn(dy)
        return true
    })
    widget.add_controller(scroll)
}

function onMiddleClick(widget: Gtk.Widget, fn: () => void) {
    const g = new Gtk.GestureClick({ button: 2 })
    g.connect("released", fn)
    widget.add_controller(g)
}

function OverviewButton() {
    return (
        <button
            class={popupOpen("overview")((o) => `bar-button launcher-button ${o ? "active" : ""}`)}
            tooltipText="Overview (Super+Tab)"
            onClicked={() => togglePopup("overview")}
        >
            <Icon name="apps" size={20} />
        </button>
    )
}

function ActiveWindow() {
    const focused = createBinding(hypr, "focusedClient")
    return (
        <box class="active-window" visible={focused((c) => !!c)}>
            <With value={focused}>
                {(c: AstalHyprland.Client | null) =>
                    c && (
                        <box spacing={8}>
                            <image gicon={createBinding(c, "class")((cls) => gicon(appIcon(cls)))} pixelSize={18} />
                            <label
                                tooltipText={createBinding(c, "title")}
                                label={createComputed(() => {
                                    const title = createBinding(c, "title")() || createBinding(c, "class")()
                                    return ellipsize(title || "", settings.bar.titleLength())
                                })}
                            />
                        </box>
                    )
                }
            </With>
        </box>
    )
}

function Clock() {
    const [now, setNow] = createState(GLib.DateTime.new_now_local())
    const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
        const t = GLib.DateTime.new_now_local()
        if (t.get_minute() !== now.peek().get_minute()) setNow(t)
        return GLib.SOURCE_CONTINUE
    })
    onCleanup(() => GLib.source_remove(id))

    return (
        <button
            class="bar-group clock"
            tooltipText={now((t) => t.format("%A, %d %B %Y")!)}
            onClicked={() => togglePopup("sidebar", "calendar")}
        >
            <box spacing={8}>
                <label class="clock-time" label={now((t) => t.format("%H:%M")!)} />
                <label class="clock-date" label={now((t) => t.format("%a %d %b")!)} />
            </box>
        </button>
    )
}

function MediaMini() {
    return (
        <box class="media-mini-wrap" visible={activePlayer((p) => !!p)}>
            <With value={activePlayer}>
                {(p: AstalMpris.Player | null) =>
                    p && (
                        <button
                            class={popupOpen("media")((o) => `bar-group media-mini ${o ? "active" : ""}`)}
                            onClicked={() => togglePopup("media")}
                            $={(self) => {
                                onMiddleClick(self, () => p.play_pause())
                                onScroll(self, (dy) => (dy > 0 ? p.next() : p.previous()))
                            }}
                        >
                            <box spacing={8}>
                                <overlay>
                                    <box
                                        class="media-mini-art"
                                        css={createBinding(p, "coverArt")((art) =>
                                            art ? `background-image: url("file://${art}");` : "",
                                        )}
                                    />
                                    <Icon
                                        $type="overlay"
                                        name={createBinding(p, "playbackStatus")((s) =>
                                            s === AstalMpris.PlaybackStatus.PLAYING ? "pause" : "play_arrow",
                                        )}
                                        size={14}
                                        class="media-mini-state"
                                    />
                                </overlay>
                                <label
                                    class="media-mini-title"
                                    label={createComputed(() => {
                                        const title = createBinding(p, "title")() || "Unknown"
                                        const artist = createBinding(p, "artist")()
                                        return ellipsize(artist ? `${title} · ${artist}` : title, 36)
                                    })}
                                />
                            </box>
                        </button>
                    )
                }
            </With>
        </box>
    )
}

function Indicators() {
    const profileIcon = createBinding(powerProfiles, "activeProfile")((p) =>
        p === "performance" ? "bolt" : p === "power-saver" ? "eco" : "",
    )

    const compact = settings.bar.compactStatus
    const line = createComputed(() => settings.battery.underline() && status.batteryLevel() !== "full")

    return (
        <button
            class={popupOpen("sidebar")((o) => `bar-group indicators ${o ? "active" : ""}`)}
            onClicked={() => togglePopup("sidebar")}
            $={(self) => onScroll(self, (dy) => status.changeVolume(status.speaker.peek(), dy < 0 ? 0.05 : -0.05))}
        >
            <box spacing={10}>
                <box visible={preset((p) => p === "gaming")}>
                    <Icon name="sports_esports" size={17} class="indicator accent" />
                </box>
                <box visible={preset((p) => p === "saver")}>
                    <Icon name="energy_savings_leaf" size={17} class="indicator accent" />
                </box>
                <box visible={profileIcon((i) => i !== "")}>
                    <Icon name={profileIcon} size={17} class="indicator" />
                </box>
                <box visible={fanMode((m) => m === "max")}>
                    <Icon name="mode_fan" size={17} class="indicator accent" />
                </box>
                <box visible={caffeine}>
                    <Icon name="coffee" size={17} class="indicator" />
                </box>
                <box visible={nightLight}>
                    <Icon name="nightlight" size={17} class="indicator" />
                </box>
                <box visible={dnd}>
                    <Icon name="do_not_disturb_on" size={17} class="indicator" />
                </box>
                <box visible={status.micMuted}>
                    <Icon name="mic_off" size={17} class="indicator warn" />
                </box>
                <box visible={createComputed(() => !compact() || status.speakerMuted())}>
                    <Icon name={status.speakerIcon} size={18} class="indicator" />
                </box>
                <Icon name={status.networkIcon} size={18} class="indicator" />
                <box visible={createComputed(() => !compact() || status.btConnected())}>
                    <Icon name={status.btIcon} size={18} class="indicator" />
                </box>
                <overlay visible={status.batteryPresent}>
                    <box spacing={3} class="battery-indicator">
                        <Icon name={status.batteryIcon} size={18} class="indicator" />
                        <label label={status.batteryPercent((p) => `${Math.round(p * 100)}%`)} />
                    </box>
                    <levelbar
                        $type="overlay"
                        class={status.batteryLevel((l) => `battery-line ${l}`)}
                        valign={Gtk.Align.END}
                        canTarget={false}
                        visible={line}
                        value={status.batteryPercent}
                    />
                </overlay>
            </box>
        </button>
    )
}

function NotificationBell() {
    const count = notifications((n) => n.length)
    return (
        <button
            class={popupOpen("sidebar")((o) => `bar-button bell ${o ? "active" : ""}`)}
            tooltipText={count((c) => (c ? `${c} notification${c === 1 ? "" : "s"}` : "No notifications"))}
            onClicked={() => togglePopup("sidebar", "notifications")}
        >
            <overlay>
                <Icon
                    name={createComputed(() => (dnd() ? "notifications_off" : count() > 0 ? "notifications_unread" : "notifications"))}
                    size={20}
                />
                <label
                    $type="overlay"
                    class="badge"
                    halign={Gtk.Align.END}
                    valign={Gtk.Align.START}
                    visible={count((c) => c > 0)}
                    label={count((c) => (c > 9 ? "9+" : String(c)))}
                />
            </overlay>
        </button>
    )
}

const MODULE_WIDGETS: Record<BarModule, (props: { monitor: string; edge: Edge }) => JSX.Element> = {
    launcher: () => <OverviewButton />,
    workspaces: ({ monitor, edge }) => <Workspaces monitor={monitor} edge={edge} />,
    window: () => <ActiveWindow />,
    clock: () => <Clock />,
    media: () => <MediaMini />,
    tray: () => <Tray />,
    status: () => <Indicators />,
    notifications: () => <NotificationBell />,
    ai: () => (
        <button class="bar-button" tooltipText="AI chat" onClicked={() => toggleAi()}>
            <Icon name="smart_toy" size={20} />
        </button>
    ),
    power: () => (
        <button class="bar-button" tooltipText="Power" onClicked={() => togglePopup("session")}>
            <Icon name="power_settings_new" size={20} />
        </button>
    ),
}

/** Right-click on an empty part of the bar opens the editor. */
function openEditorOnRightClick(bar: Gtk.Widget) {
    const click = new Gtk.GestureClick({ button: 3 })
    click.connect("released", (_g, _n, x, y) => {
        for (let w = bar.pick(x, y, Gtk.PickFlags.DEFAULT); w && w !== bar; w = w.get_parent()) {
            if (w.has_css_class("bar-group") || w.has_css_class("bar-button")) return
        }
        togglePopup("settings", "layout")
    })
    bar.add_controller(click)
}

export default function Bar({ gdkmonitor, edge }: { gdkmonitor: Gdk.Monitor; edge: Edge }) {
    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
    const monitor = gdkmonitor.get_connector() ?? ""
    const { height, style, modules } = settings.bar
    const gap = style.get((s) => (s === "floating" ? 8 : 0))

    const slot = (name: "left" | "center" | "right") => (
        <box $type={name === "left" ? "start" : name === "right" ? "end" : "center"} spacing={6} valign={Gtk.Align.CENTER}>
            <For each={modules.get((l) => slotModules(l, `${edge}-${name}`))}>
                {(id: BarModule) => MODULE_WIDGETS[id]({ monitor, edge })}
            </For>
        </box>
    )

    return (
        <window
            visible={hasBar(edge)}
            name={`bar-${edge}-${monitor}`}
            namespace="ags-bar"
            class="bar-window"
            gdkmonitor={gdkmonitor}
            application={app}
            layer={Astal.Layer.TOP}
            exclusivity={Astal.Exclusivity.EXCLUSIVE}
            anchor={(edge === "top" ? TOP : BOTTOM) | LEFT | RIGHT}
            marginTop={gap((g) => (edge === "top" ? g : 0))}
            marginBottom={gap((g) => (edge === "bottom" ? g : 0))}
            marginStart={gap}
            marginEnd={gap}
        >
            <centerbox class={style.get((s) => `bar ${s}`)} heightRequest={height.get} $={openEditorOnRightClick}>
                {slot("left")}
                {slot("center")}
                {slot("right")}
            </centerbox>
        </window>
    )
}
