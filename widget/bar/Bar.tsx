import app from "ags/gtk4/app"
import { Gtk, Gdk, Astal } from "ags/gtk4"
import AstalHyprland from "gi://AstalHyprland"
import GLib from "gi://GLib"
import AstalMpris from "gi://AstalMpris"
import { createBinding, With, createComputed, createState, onCleanup, For } from "gnim"
import { appIcon, gicon } from "../../shared/lib/app-icons"
import { hypr } from "../../shared/lib/hyprland"
import { pictureStyle } from "../../shared/lib/image"
import { ellipsize, launch, shellQuote } from "../../shared/lib/util"
import { activePlayer } from "../../shared/services/desktop/media"
import { dnd, notifications } from "../../shared/services/desktop/notifications"
import { changeVolume, micMuted, speaker, speakerIcon, speakerMuted } from "../../shared/services/devices/audio"
import { batteryColor, batteryIcon, batteryPercent, batteryPresent } from "../../shared/services/devices/battery"
import { btConnected, btIcon } from "../../shared/services/devices/bluetooth"
import { fanMode } from "../../shared/services/devices/fans"
import { networkIcon } from "../../shared/services/devices/network"
import { powerProfile } from "../../shared/services/devices/power-profile"
import { popupOpen, togglePopup } from "../../shared/services/popups"
import { caffeine } from "../../shared/services/power/caffeine"
import { nightLight } from "../../shared/services/power/night-light"
import { preset } from "../../shared/services/power/presets"
import { toggleAi } from "../../shared/services/windows"
import { BARS, Edge, hasBar, itemOption, slotModules } from "../../shared/settings/bar"
import { BarModule } from "../../shared/settings/bar-layouts"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import Tray from "./Tray"
import Workspaces from "./Workspaces"
import { batteryLineCss, chargeFillCss } from "./charge"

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
            <Icon name={itemOption("launcher", "icon", "apps").get} size={20} />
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
                            <image
                                visible={itemOption("window", "icon", true).get}
                                gicon={createBinding(c, "class")((cls) => gicon(appIcon(cls)))}
                                pixelSize={18}
                            />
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
    const timeFormat = itemOption("clock", "time", "%H:%M")
    const dateFormat = itemOption("clock", "date", "%a %d %b")
    const [time, setTime] = createState("")
    const [date, setDate] = createState("")
    const [tooltip, setTooltip] = createState("")
    const tick = () => {
        const t = GLib.DateTime.new_now_local()
        setTime((t.format(timeFormat.peek()) ?? "").trim())
        setDate((t.format(dateFormat.peek()) ?? "").trim())
        setTooltip(t.format("%A, %d %B %Y") ?? "")
    }
    tick()
    onCleanup(timeFormat.get.subscribe(tick))
    onCleanup(dateFormat.get.subscribe(tick))
    const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => (tick(), GLib.SOURCE_CONTINUE))
    onCleanup(() => GLib.source_remove(id))

    return (
        <button
            class="bar-group clock"
            tooltipText={tooltip}
            onClicked={() => togglePopup("sidebar", "calendar")}
        >
            <box spacing={8}>
                <label class="clock-time" label={time} />
                <label class="clock-date" label={date} visible={date((d) => d !== "")} />
            </box>
        </button>
    )
}

function MediaMini() {
    const length = itemOption("media", "length", 36)
    const showTitle = itemOption("media", "title", true)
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
                                        css={createBinding(p, "coverArt")(pictureStyle)}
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
                                    visible={showTitle.get}
                                    label={createComputed(() => {
                                        const title = createBinding(p, "title")() || "Unknown"
                                        const artist = createBinding(p, "artist")()
                                        return ellipsize(artist ? `${title} · ${artist}` : title, length())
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

const PROFILE_ICONS: Record<string, string> = { "performance": "bolt", "power-saver": "eco" }

function Indicators() {
    const profileIcon = powerProfile((p) => PROFILE_ICONS[p] ?? "")

    const compact = settings.bar.compactStatus
    const hidden = itemOption<string[]>("status", "hidden", [])
    /** Visible when `when` holds and the icon isn't turned off in Customize. */
    const shown = (icon: string, when: () => boolean = () => true) =>
        createComputed(() => !hidden().includes(icon) && when())
    const line = createComputed(() => settings.battery.underline() && batteryColor() !== "")
    const tint = batteryColor((c) => (c ? `color: ${c};` : ""))

    return (
        <button
            class={popupOpen("sidebar")((o) => `bar-group indicators ${o ? "active" : ""}`)}
            onClicked={() => togglePopup("sidebar")}
            $={(self) => onScroll(self, (dy) => changeVolume(speaker.peek(), dy < 0 ? 0.05 : -0.05))}
        >
            <box spacing={10}>
                <box visible={shown("mode", () => preset() === "gaming")}>
                    <Icon name="sports_esports" size={17} class="indicator accent" />
                </box>
                <box visible={shown("mode", () => preset() === "saver")}>
                    <Icon name="energy_savings_leaf" size={17} class="indicator accent" />
                </box>
                <box visible={shown("profile", () => profileIcon() !== "")}>
                    <Icon name={profileIcon} size={17} class="indicator" />
                </box>
                <box visible={shown("fan", () => fanMode() === "max")}>
                    <Icon name="mode_fan" size={17} class="indicator accent" />
                </box>
                <box visible={shown("caffeine", caffeine)}>
                    <Icon name="coffee" size={17} class="indicator" />
                </box>
                <box visible={shown("nightlight", nightLight)}>
                    <Icon name="nightlight" size={17} class="indicator" />
                </box>
                <box visible={shown("dnd", dnd)}>
                    <Icon name="do_not_disturb_on" size={17} class="indicator" />
                </box>
                <box visible={shown("mic", micMuted)}>
                    <Icon name="mic_off" size={17} class="indicator warn" />
                </box>
                <box visible={shown("sound", () => !compact() || speakerMuted())}>
                    <Icon name={speakerIcon} size={18} class="indicator" />
                </box>
                <box visible={shown("network")}>
                    <Icon name={networkIcon} size={18} class="indicator" />
                </box>
                <box visible={shown("bluetooth", () => !compact() || btConnected())}>
                    <Icon name={btIcon} size={18} class="indicator" />
                </box>
                <overlay visible={shown("battery", batteryPresent)}>
                    <box spacing={3} class="battery-indicator">
                        <box css={tint}>
                            <Icon name={batteryIcon} size={18} />
                        </box>
                        <label
                            visible={shown("percent")}
                            css={tint}
                            label={batteryPercent((p) => `${Math.round(p * 100)}%`)}
                        />
                    </box>
                    <box
                        $type="overlay"
                        class="battery-line"
                        css={batteryLineCss}
                        valign={Gtk.Align.END}
                        canTarget={false}
                        visible={line}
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
                    visible={createComputed(() => count() > 0 && itemOption("notifications", "count", true)())}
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
            <Icon name={itemOption("ai", "icon", "smart_toy").get} size={20} />
        </button>
    ),
    power: () => (
        <button class="bar-button" tooltipText="Power" onClicked={() => togglePopup("session")}>
            <Icon name={itemOption("power", "icon", "power_settings_new").get} size={20} />
        </button>
    ),
}

/** Name the widget for its CSS rules (services/theme.ts) and add the custom click commands. */
function createItem(id: BarModule, props: { monitor: string; edge: Edge }) {
    const widget = MODULE_WIDGETS[id](props) as Gtk.Widget
    widget.name = `item-${id}`
    for (const [button, prop] of [[2, "middle"], [3, "right"]] as const) {
        const cmd = itemOption(id, prop, "")
        const click = new Gtk.GestureClick({ button, propagationPhase: Gtk.PropagationPhase.CAPTURE })
        click.connect("pressed", (g) => {
            // Without a command, the item's own middle/right click keeps working.
            if (!cmd.peek()) return void g.set_state(Gtk.EventSequenceState.DENIED)
            g.set_state(Gtk.EventSequenceState.CLAIMED)
            launch(`bash -c ${shellQuote(cmd.peek())}`)
        })
        widget.add_controller(click)
    }
    return widget
}

/** Right-click on an empty part of the bar opens the editor. */
function openEditorOnRightClick(bar: Gtk.Widget) {
    const click = new Gtk.GestureClick({ button: 3 })
    click.connect("released", (_g, _n, x, y) => {
        for (let w = bar.pick(x, y, Gtk.PickFlags.DEFAULT); w && w !== bar; w = w.get_parent()) {
            if (w.has_css_class("bar-group") || w.has_css_class("bar-button")) return
        }
        togglePopup("settings", "bar")
    })
    bar.add_controller(click)
}

export default function Bar({ gdkmonitor, edge }: { gdkmonitor: Gdk.Monitor; edge: Edge }) {
    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
    const monitor = gdkmonitor.get_connector() ?? ""
    const { height, style, spacing, gap: distance } = BARS[edge]
    const { modules } = settings.bar
    const gap = createComputed(() => (style() === "floating" ? distance() : 0))

    const slot = (name: "left" | "center" | "right") => (
        <box $type={name === "left" ? "start" : name === "right" ? "end" : "center"} spacing={spacing.get} valign={Gtk.Align.CENTER}>
            <For each={modules.get((l) => slotModules(l, `${edge}-${name}`))}>
                {(id: BarModule) => createItem(id, { monitor, edge })}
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
            marginLeft={gap}
            marginRight={gap}
            $={(win) => {
                // GTK windows grow with their content, but don't shrink again by themselves.
                const shrink = () => win.set_default_size(1, 1)
                for (const o of [height, BARS[edge].padding, style, modules]) onCleanup(o.get.subscribe(shrink))
            }}
        >
            <centerbox class={style.get((s) => `bar ${edge} ${s}`)} heightRequest={height.get} css={chargeFillCss(edge)} $={openEditorOnRightClick}>
                {slot("left")}
                {slot("center")}
                {slot("right")}
            </centerbox>
        </window>
    )
}
