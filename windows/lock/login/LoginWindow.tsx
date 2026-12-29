// How the login screen looks. It has the options of the lock screen, which shared/services/look/lock-css.ts turns
// into styles. What hyprlock makes of them is in ../config.ts.
import { Gtk, Gdk } from "ags/gtk4"
import GLib from "gi://GLib"
import { Accessor, createComputed, createState, onCleanup } from "gnim"
import { isPicture, pictureStyle } from "../../../shared/lib/image"
import { shortTime } from "../../../shared/settings/clock"
import { settings } from "../../../shared/settings/options"
import { Icon } from "../../../shared/ui/Icon"
import { BottomRow } from "../parts"
import { checking, Door, entries, message } from "./state"

const { lock } = settings

/** Seconds count too, for a date format or text that has them. */
function Clock() {
    const [now, setNow] = createState(GLib.DateTime.new_now_local())
    const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => (setNow(GLib.DateTime.new_now_local()), GLib.SOURCE_CONTINUE))
    onCleanup(() => GLib.source_remove(id))
    const time = createComputed(() => {
        const format = shortTime().replace(" %p", "")
        return now().format(lock.clockStyle() === "stacked" ? format.replace("%-I", "%I").replace(":", "\n") : format) ?? ""
    })
    const date = createComputed(() => (lock.date() && now().format(lock.date())) || "")
    return (
        <box orientation={Gtk.Orientation.VERTICAL} halign={Gtk.Align.CENTER}>
            <label class="lock-time" label={time} justify={Gtk.Justification.CENTER} visible={lock.clock.get} />
            <label class="lock-date" label={date} visible={date((d) => d !== "")} />
            <label class="lock-text" label={lock.text.get} visible={lock.text.get((t) => t !== "")} justify={Gtk.Justification.CENTER} wrap />
        </box>
    )
}

function Face({ path }: { path: Accessor<string> }) {
    const has = path(isPicture)
    return (
        <box class="lock-avatar" halign={Gtk.Align.CENTER} visible={lock.avatar.get}>
            <box class="lock-avatar-img" css={path(pictureStyle)} visible={has} />
            <box hexpand halign={Gtk.Align.CENTER} visible={has((h) => !h)}>
                <Icon name="person" class="lock-avatar-icon" fill />
            </box>
        </box>
    )
}

/** Without other users it's only the name. */
function UserName({ door: { name, switchUser } }: { door: Door }) {
    const arrow = (icon: string, step: 1 | -1) => (
        <button class="icon-button" focusOnClick={false} tooltipText="Another user" onClicked={() => switchUser!(step)}>
            <Icon name={icon} size={20} />
        </button>
    )
    if (!switchUser) return <label class="lock-user" label={name} visible={lock.userName.get} />
    return (
        <box halign={Gtk.Align.CENTER} spacing={8}>
            {arrow("chevron_left", -1)}
            <label class="lock-user" label={name} />
            {arrow("chevron_right", 1)}
        </box>
    )
}

function PasswordBox({ door }: { door: Door }) {
    const capsLock = createState(false)
    let entry: Gtk.PasswordEntry
    return (
        <box class="lock-auth" orientation={Gtk.Orientation.VERTICAL} spacing={10} halign={Gtk.Align.CENTER}>
            <Face path={door.face} />
            <UserName door={door} />
            <box class={lock.fieldStyle.get((f) => `lock-entry-box ${f}`)} spacing={8} halign={Gtk.Align.CENTER}>
                <Icon name="lock" size={18} class="lock-entry-icon" />
                <Gtk.PasswordEntry
                    class="lock-entry"
                    hexpand
                    placeholderText={createComputed(() => lock.prompt() || door.prompt())}
                    showPeekIcon
                    sensitive={checking((c) => !c)}
                    $={(self) => {
                        entry = self
                        entries.push(self)
                        onCleanup(() => {
                            const i = entries.indexOf(self)
                            if (i >= 0) entries.splice(i, 1)
                        })
                        self.connect("activate", () => door.enter(self.text))
                        const kb = Gdk.Display.get_default()?.get_default_seat()?.get_keyboard()
                        if (kb) {
                            capsLock[1](kb.capsLockState)
                            const id = kb.connect("notify::caps-lock-state", () => capsLock[1](kb.capsLockState))
                            onCleanup(() => kb.disconnect(id))
                        }
                    }}
                />
                <button
                    class="lock-submit"
                    focusOnClick={false}
                    visible={lock.button.get}
                    sensitive={checking((c) => !c)}
                    onClicked={() => door.enter(entry.text)}
                >
                    <Icon name={checking((c) => (c ? "hourglass_top" : "arrow_forward"))} size={20} />
                </button>
            </box>
            <label class="lock-message" label={message} visible={message((m) => m !== "")} />
            <label class="lock-caps" label="Caps Lock is on" visible={capsLock[0]} />
        </box>
    )
}

function Content({ door }: { door: Door }) {
    const picture = createComputed(() => (lock.picture() === "wallpaper" ? settings.wallpaper.current() : lock.picture()))
    const split = lock.layout.get((l) => l === "split")
    const side = lock.layout.get((l) => (l === "left" ? Gtk.Align.START : l === "right" ? Gtk.Align.END : Gtk.Align.CENTER))
    return (
        <overlay hexpand vexpand>
            <box class="lock-background" hexpand vexpand css={picture(pictureStyle)} />
            <box $type="overlay" class="lock-scrim" hexpand vexpand />
            <centerbox $type="overlay" orientation={Gtk.Orientation.VERTICAL} class="lock-content">
                <box
                    $type="center"
                    class="lock-main"
                    orientation={Gtk.Orientation.VERTICAL}
                    spacing={36}
                    halign={side}
                    valign={split((s) => (s ? Gtk.Align.FILL : Gtk.Align.CENTER))}
                    vexpand={split}
                >
                    <box vexpand={split} valign={split((s) => (s ? Gtk.Align.START : Gtk.Align.CENTER))} halign={Gtk.Align.CENTER}>
                        <Clock />
                    </box>
                    <PasswordBox door={door} />
                </box>
                <box $type="end" orientation={Gtk.Orientation.VERTICAL}>
                    <BottomRow
                        center={
                            !!door.session &&
                            ((
                                <button class="lock-session" focusOnClick={false} tooltipText="Another desktop" onClicked={door.session.next}>
                                    <label label={door.session.label} />
                                </button>
                            ) as JSX.Element)
                        }
                    />
                </box>
            </centerbox>
        </overlay>
    )
}

export function LoginWindow({ door }: { door: Door }) {
    return (
        <Gtk.Window class="lock-window" decorated={false}>
            <Content door={door} />
        </Gtk.Window>
    ) as Gtk.Window
}
