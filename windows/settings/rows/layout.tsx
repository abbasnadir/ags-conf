// Frames for settings pages: page, titled card, row.
import { Gtk } from "ags/gtk4"
import { Accessor, createState, onCleanup } from "gnim"
import { animated } from "../../../shared/settings/animations"
import { Icon } from "../../../shared/ui/Icon"
import { canGoBack, goBack } from "../nav"

export type Visible = Accessor<boolean> | boolean
type Child = JSX.Element | JSX.Element[] | false
type Text = string | Accessor<string>

export function Texts({ title, hint }: { title: Text; hint?: Text }) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
            <label class="settings-title" label={title} halign={Gtk.Align.START} />
            {hint && <label class="hint" label={hint} halign={Gtk.Align.START} xalign={0} wrap />}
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
                <button
                    class="icon-button"
                    tooltipText="Back"
                    visible={onBack ? true : canGoBack}
                    onClicked={onBack ?? goBack}
                    valign={Gtk.Align.CENTER}
                >
                    <Icon name="arrow_back" size={20} />
                </button>
                {icon && <Icon name={icon} size={22} class="accent" />}
                <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
                    <label class="settings-heading" label={title} halign={Gtk.Align.START} />
                    {hint && <label class="hint" label={hint} halign={Gtk.Align.START} xalign={0} wrap />}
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

/** Everything that is folded in, and how to open it */
const folds = new Map<Gtk.Widget, () => void>()

/** Folds out whatever hides a widget. */
export function unfold(widget: Gtk.Widget) {
    for (let w: Gtk.Widget | null = widget; w; w = w.get_parent()) folds.get(w)?.()
}

function Fold({ open, onOpen, children }: { open: Accessor<boolean>; onOpen: () => void; children: JSX.Element }) {
    return (
        <revealer
            revealChild={open}
            transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN}
            transitionDuration={animated(160)}
            $={(self) => {
                folds.set(self, () => open.peek() || onOpen())
                onCleanup(() => folds.delete(self))
            }}
        >
            {children}
        </revealer>
    )
}

/** Titled card. Its children are rows, separated by lines. `folded` ones only show their title at first. */
export function Section({
    title,
    hint,
    end,
    folded = false,
    visible = true,
    children,
}: {
    title?: string
    hint?: Text
    /** shown at the right of the title */
    end?: JSX.Element
    folded?: boolean
    visible?: Visible
    children?: Child | Child[]
}) {
    const [open, setOpen] = createState(!folded)
    const head = (
        <box class="settings-section-head" spacing={10} hexpand>
            <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
                <label class="settings-section-title" label={title ?? ""} halign={Gtk.Align.START} />
                {hint && <label class="hint" label={hint} halign={Gtk.Align.START} xalign={0} wrap />}
            </box>
            {!folded && end}
        </box>
    ) as JSX.Element
    const card = (
        <box class="settings-card" orientation={Gtk.Orientation.VERTICAL}>
            {children as JSX.Element}
        </box>
    ) as JSX.Element
    if (!folded) {
        return (
            <box class="settings-section" orientation={Gtk.Orientation.VERTICAL} spacing={8} visible={visible}>
                {title && head}
                {card}
            </box>
        )
    }
    return (
        <box class="settings-section" orientation={Gtk.Orientation.VERTICAL} visible={visible}>
            <box spacing={6}>
                <button hexpand class={open((o) => `disclosure section-fold ${o ? "open" : ""}`)} onClicked={() => setOpen(!open.peek())}>
                    <box spacing={10}>
                        {head}
                        <Icon name={open((o) => (o ? "expand_less" : "expand_more"))} size={20} class="dim" />
                    </box>
                </button>
                {end && (
                    <box visible={open} valign={Gtk.Align.CENTER}>
                        {end}
                    </box>
                )}
            </box>
            <Fold open={open} onOpen={() => setOpen(true)}>
                {card}
            </Fold>
        </box>
    )
}

/** Text on the left, control on the right. */
export function Row({
    title,
    hint,
    start,
    visible = true,
    children,
}: {
    title: Text
    hint?: Text
    /** shown before the title */
    start?: JSX.Element
    visible?: Visible
    children?: Child | Child[]
}) {
    return (
        <box class="settings-row" spacing={start ? 12 : 16} visible={visible}>
            {start}
            <Texts title={title} hint={hint} />
            {children as JSX.Element}
        </box>
    )
}

/** Row that needs the full width for its content. */
export function Block({
    title,
    hint,
    visible = true,
    children,
}: {
    title?: Text
    hint?: Text
    visible?: Visible
    children?: Child | Child[]
}) {
    return (
        <box class="settings-row" orientation={Gtk.Orientation.VERTICAL} spacing={8} visible={visible}>
            {title && <Texts title={title} hint={hint} />}
            {children as JSX.Element}
        </box>
    )
}

/** Row that leads to another place. */
export function LinkRow({
    title,
    hint,
    icon,
    start,
    changed,
    visible = true,
    onClicked,
}: {
    title: Text
    hint?: Text
    icon?: string
    /** shown before the title instead of an icon */
    start?: JSX.Element
    /** marks it with a dot */
    changed?: Accessor<boolean>
    visible?: Visible
    onClicked: () => void
}) {
    return (
        <box class="settings-row" visible={visible}>
            <button class="disclosure" hexpand onClicked={onClicked}>
                <box spacing={12}>
                    {icon && <Icon name={icon} size={20} class="dim" />}
                    {start}
                    <Texts title={title} hint={hint} />
                    {changed && <box class="changed-dot" valign={Gtk.Align.CENTER} tooltipText="Changed" visible={changed} />}
                    <Icon name="chevron_right" size={20} class="dim" />
                </box>
            </button>
        </box>
    )
}

/** Row that shows its current value and folds out to change it. */
export function Disclosure({
    title,
    hint,
    start,
    end,
    visible = true,
    onOpen,
    children,
}: {
    title: Text
    hint?: Text
    /** shown before the title */
    start?: JSX.Element
    /** shown on the right while folded */
    end?: JSX.Element
    onOpen?: () => void
    visible?: Visible
    children?: Child | Child[]
}) {
    const [open, setOpen] = createState(false)
    const change = (value: boolean) => (setOpen(value), value && onOpen?.())
    return (
        <box class="settings-row" orientation={Gtk.Orientation.VERTICAL} visible={visible}>
            <button class="disclosure" onClicked={() => change(!open.peek())}>
                <box spacing={start ? 12 : 10}>
                    {start}
                    <Texts title={title} hint={hint} />
                    {end}
                    <Icon name={open((o) => (o ? "expand_less" : "expand_more"))} size={20} class="dim" />
                </box>
            </button>
            <Fold open={open} onOpen={() => change(true)}>
                <box class="disclosure-body" orientation={Gtk.Orientation.VERTICAL} spacing={10}>
                    {children as JSX.Element}
                </box>
            </Fold>
        </box>
    )
}
