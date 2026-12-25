// Frames for settings pages: page, titled card, row.
import { Gtk } from "ags/gtk4"
import { Accessor, createState } from "gnim"
import { animated } from "../../../shared/settings/animations"
import { Icon } from "../../../shared/ui/Icon"

export type Visible = Accessor<boolean> | boolean
type Child = JSX.Element | JSX.Element[] | false
type Text = string | Accessor<string>

export function Texts({ title, hint, note }: { title: Text; hint?: Text; note?: Accessor<string> }) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
            <label class="settings-title" label={title} halign={Gtk.Align.START} />
            {hint && <label class="hint" label={hint} halign={Gtk.Align.START} xalign={0} wrap />}
            {note && (
                <box class="settings-note" spacing={4} visible={note((n) => n !== "")}>
                    <Icon name="help" size={14} />
                    <label class="hint" label={note} halign={Gtk.Align.START} xalign={0} wrap />
                </box>
            )}
        </box>
    )
}

/** One screen of the settings window. With `onBack` it's a detail screen of another page. */
export function Page({
    title,
    hint,
    icon,
    end,
    onBack,
    visible = true,
    children,
}: {
    title: Text
    hint?: string
    icon?: Text
    /** shown at the right of the title */
    end?: JSX.Element
    onBack?: () => void
    visible?: Visible
    children?: Child | Child[]
}) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={10} visible={visible} hexpand>
            <box class="settings-head" spacing={10}>
                {onBack && (
                    <button class="icon-button" tooltipText="Back" onClicked={onBack} valign={Gtk.Align.CENTER}>
                        <Icon name="arrow_back" size={20} />
                    </button>
                )}
                {icon && <Icon name={icon} size={22} class="accent" />}
                <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
                    <label class="settings-heading" label={title} halign={Gtk.Align.START} />
                    {hint && <label class="hint" label={hint} halign={Gtk.Align.START} />}
                </box>
                {end}
            </box>
            <scrolledwindow hexpand vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                <box class="settings-page" orientation={Gtk.Orientation.VERTICAL} spacing={18}>
                    {children as JSX.Element}
                </box>
            </scrolledwindow>
        </box>
    )
}

/** Titled card. Its children are rows, separated by lines. */
export function Section({
    title,
    hint,
    visible = true,
    children,
}: {
    title?: string
    hint?: string
    visible?: Visible
    children?: Child | Child[]
}) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8} visible={visible}>
            {title && (
                <box orientation={Gtk.Orientation.VERTICAL} class="settings-section-head">
                    <label class="settings-section-title" label={title} halign={Gtk.Align.START} />
                    {hint && <label class="hint" label={hint} halign={Gtk.Align.START} xalign={0} wrap />}
                </box>
            )}
            <box class="settings-card" orientation={Gtk.Orientation.VERTICAL}>
                {children as JSX.Element}
            </box>
        </box>
    )
}

/** Text on the left, control on the right. */
export function Row({
    title,
    hint,
    note,
    visible = true,
    children,
}: {
    title: Text
    hint?: Text
    /** stands out, and is hidden while empty */
    note?: Accessor<string>
    visible?: Visible
    children?: Child | Child[]
}) {
    return (
        <box class="settings-row" spacing={16} visible={visible}>
            <Texts title={title} hint={hint} note={note} />
            {children as JSX.Element}
        </box>
    )
}

/** Row that needs the full width for its content. */
export function Block({
    title,
    hint,
    note,
    visible = true,
    children,
}: {
    title?: Text
    hint?: Text
    note?: Accessor<string>
    visible?: Visible
    children?: Child | Child[]
}) {
    return (
        <box class="settings-row" orientation={Gtk.Orientation.VERTICAL} spacing={8} visible={visible}>
            {title && <Texts title={title} hint={hint} note={note} />}
            {children as JSX.Element}
        </box>
    )
}

/** Row that shows its current value and folds out to change it. */
export function Disclosure({
    title,
    hint,
    note,
    end,
    visible = true,
    onOpen,
    children,
}: {
    title: Text
    hint?: Text
    note?: Accessor<string>
    /** shown on the right while folded */
    end?: JSX.Element
    onOpen?: () => void
    visible?: Visible
    children?: Child | Child[]
}) {
    const [open, setOpen] = createState(false)
    return (
        <box class="settings-row" orientation={Gtk.Orientation.VERTICAL} visible={visible}>
            <button class="disclosure" onClicked={() => (setOpen(!open.peek()), open.peek() && onOpen?.())}>
                <box spacing={10}>
                    <Texts title={title} hint={hint} note={note} />
                    {end}
                    <Icon name={open((o) => (o ? "expand_less" : "expand_more"))} size={20} class="dim" />
                </box>
            </button>
            <revealer revealChild={open} transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN} transitionDuration={animated(160)}>
                <box class="disclosure-body" orientation={Gtk.Orientation.VERTICAL} spacing={10}>
                    {children as JSX.Element}
                </box>
            </revealer>
        </box>
    )
}
