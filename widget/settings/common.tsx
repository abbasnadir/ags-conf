import { Gtk } from "ags/gtk4"
import { Accessor, For, With, createComputed, createState } from "gnim"
import { Option } from "../../lib/settings"
import { parseHex } from "../../lib/color"
import { Icon } from "../../lib/icons"
import { thumbnail } from "../../lib/image"
import { closePopup, openPopup } from "../../lib/popup"
import { clamp } from "../../lib/util"
import { refreshWallpapers, wallpapers } from "../../services/wallpaper"
import { Segmented } from "../sidebar/common"
import type { Part } from "../sidebar/parts"

type Visible = Accessor<boolean> | boolean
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
    visible = true,
    children,
}: {
    title: Text
    hint?: Text
    visible?: Visible
    children?: Child | Child[]
}) {
    return (
        <box class="settings-row" spacing={16} visible={visible}>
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

/** Row that shows its current value and folds out to change it. */
export function Disclosure({
    title,
    hint,
    end,
    visible = true,
    onOpen,
    children,
}: {
    title: Text
    hint?: Text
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
                    <Texts title={title} hint={hint} />
                    {end}
                    <Icon name={open((o) => (o ? "expand_less" : "expand_more"))} size={20} class="dim" />
                </box>
            </button>
            <revealer revealChild={open} transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN} transitionDuration={160}>
                <box class="disclosure-body" orientation={Gtk.Orientation.VERTICAL} spacing={10}>
                    {children as JSX.Element}
                </box>
            </revealer>
        </box>
    )
}

export function SwitchRow({
    title,
    hint,
    option,
    visible = true,
}: {
    title: string
    hint?: string
    option: Option<boolean>
    visible?: Visible
}) {
    return (
        <Row title={title} hint={hint} visible={visible}>
            <switch
                valign={Gtk.Align.CENTER}
                active={option.get}
                onNotifyActive={(self) => self.active !== option.peek() && option.set(self.active)}
            />
        </Row>
    )
}

export function SliderRow({
    title,
    hint,
    option,
    min,
    max,
    step,
    format = String,
    visible = true,
}: {
    title: string
    hint?: string
    option: Option<number>
    min: number
    max: number
    step: number
    format?: (v: number) => string
    visible?: Visible
}) {
    return (
        <Row title={title} hint={hint} visible={visible}>
            <slider
                widthRequest={240}
                min={min}
                max={max}
                value={option.get}
                onChangeValue={(_s, _scroll, v) => {
                    const value = clamp(Number((Math.round(v / step) * step).toFixed(3)), min, max)
                    if (value !== option.peek()) option.set(value)
                    return true
                }}
            />
            <label class="slider-value" widthChars={5} xalign={1} label={option.get(format)} />
        </Row>
    )
}

/** A few options: next to the title when they fit, below it otherwise. */
export function ChoiceRow<T extends string>({
    title,
    hint,
    option,
    options,
    visible = true,
}: {
    title: string
    hint?: string
    option: Option<T>
    options: { id: T; label: string; icon?: string }[]
    visible?: Visible
}) {
    const buttons = <Segmented options={options} value={option.get} onSelect={option.set} />
    if (options.reduce((n, o) => n + o.label.length + 4, 0) > 46) {
        return (
            <Block title={title} hint={hint} visible={visible}>
                {buttons}
            </Block>
        )
    }
    return (
        <Row title={title} hint={hint} visible={visible}>
            <box class="compact-choice" valign={Gtk.Align.CENTER}>
                {buttons}
            </box>
        </Row>
    )
}

export const percent = (v: number) => `${Math.round(v * 100)}%`

/** Text field that saves on Enter and when it loses focus. `parse` returns null for unusable input. */
export function TextField({
    option,
    placeholder,
    width = 26,
    hexpand = false,
    parse = (text) => text.trim(),
}: {
    option: Option<string>
    placeholder?: string | Accessor<string>
    width?: number
    hexpand?: boolean
    parse?: (text: string) => string | null
}) {
    return (
        <entry
            widthChars={width}
            hexpand={hexpand}
            valign={Gtk.Align.CENTER}
            placeholderText={placeholder ?? ""}
            text={option.get}
            $={(self) => {
                const commit = () => {
                    if (self.text === option.peek()) return
                    const value = parse(self.text)
                    if (value !== null) option.set(value)
                    self.text = option.peek()
                }
                self.connect("activate", commit)
                const focus = new Gtk.EventControllerFocus()
                focus.connect("leave", commit)
                self.add_controller(focus)
            }}
        />
    )
}

export function TextRow({
    title,
    hint,
    visible = true,
    ...field
}: { title: string; hint?: string; visible?: Visible } & Parameters<typeof TextField>[0]) {
    return (
        <Row title={title} hint={hint} visible={visible}>
            <TextField {...field} />
        </Row>
    )
}

/**
 * Wrapping list for items that can change. It is rebuilt every time, because a FlowBox wraps its
 * children in extra widgets that <For> can't take out again.
 */
export function Flow({
    items,
    perLine,
    minPerLine = 1,
    spacing = 6,
    children,
}: {
    items: Accessor<string[]>
    perLine: number
    minPerLine?: number
    spacing?: number
    children: (id: string) => JSX.Element
}) {
    const key = createComputed(() => JSON.stringify(items()))
    return (
        <box>
            <With value={key}>
                {(k) => (
                    <Gtk.FlowBox
                        hexpand
                        selectionMode={Gtk.SelectionMode.NONE}
                        minChildrenPerLine={minPerLine}
                        maxChildrenPerLine={perLine}
                        homogeneous={minPerLine === perLine}
                        columnSpacing={spacing}
                        rowSpacing={spacing}
                    >
                        {(JSON.parse(k) as string[]).map(children)}
                    </Gtk.FlowBox>
                )}
            </With>
        </box>
    )
}

export function Chips({ option, options }: { option: Option<string>; options: { id: string; label: string }[] }) {
    return (
        <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} maxChildrenPerLine={8} columnSpacing={6} rowSpacing={6}>
            {options.map((o) => (
                <button class={option.get((v) => `chip ${v === o.id ? "active" : ""}`)} onClicked={() => option.set(o.id)}>
                    <label label={o.label} />
                </button>
            ))}
        </Gtk.FlowBox>
    )
}

/** Like ChoiceRow, for longer lists. */
export function ChipsRow({
    title,
    hint,
    option,
    options,
    visible = true,
}: {
    title: string
    hint?: string
    option: Option<string>
    options: { id: string; label: string }[]
    visible?: Visible
}) {
    return (
        <Block title={title} hint={hint} visible={visible}>
            <Chips option={option} options={options} />
        </Block>
    )
}

export const SWATCHES = [
    "#ef5350", "#ff7043", "#ffb300", "#c0ca33", "#66bb6a", "#26a69a",
    "#29b6f6", "#5c7cfa", "#9575cd", "#ec407a", "#8d6e63", "#90a4ae",
]

/** A color or "" for the theme's own. With `allowNone` it can also be "none". */
export function ColorRow({
    title,
    hint,
    option,
    allowNone = false,
}: {
    title: string
    hint?: string
    option: Option<string>
    allowNone?: boolean
}) {
    const special = (id: string, label: string) => (
        <button class={option.get((v) => `chip ${v === id ? "active" : ""}`)} onClicked={() => option.set(id)}>
            <label label={label} />
        </button>
    )
    return (
        <Disclosure
            title={title}
            hint={hint}
            end={
                (
                    <box spacing={8}>
                        <box
                            class="color-dot"
                            valign={Gtk.Align.CENTER}
                            visible={option.get((v) => v.startsWith("#"))}
                            css={option.get((v) => (v.startsWith("#") ? `background-color: ${v};` : ""))}
                        />
                        <label class="row-value" label={option.get((v) => (v === "" ? "Theme" : v === "none" ? "None" : v))} />
                    </box>
                ) as JSX.Element
            }
        >
            <box spacing={6}>
                {special("", "Theme")}
                {allowNone && special("none", "None")}
                <box spacing={4} homogeneous hexpand>
                    {SWATCHES.map((s) => (
                        <button
                            class={option.get((v) => `color-swatch ${v === s ? "active" : ""}`)}
                            css={`background-color: ${s};`}
                            tooltipText={s}
                            onClicked={() => option.set(s)}
                        />
                    ))}
                </box>
                <TextField
                    option={option}
                    width={8}
                    placeholder="#hex"
                    parse={(text) => (text.trim() === "" ? "" : parseHex(text))}
                />
            </box>
        </Disclosure>
    )
}

export function IconRow({
    title,
    option,
    icons,
    allowNone = false,
}: {
    title: string
    option: Option<string>
    icons: string[]
    allowNone?: boolean
}) {
    const cell = (icon: string) => (
        <button
            class={option.get((v) => `icon-choice ${v === icon ? "active" : ""}`)}
            tooltipText={icon || "No icon"}
            onClicked={() => option.set(icon)}
        >
            <Icon name={icon || "block"} size={18} />
        </button>
    )
    return (
        <Disclosure title={title} end={(<Icon name={option.get((v) => v || "block")} size={20} />) as JSX.Element}>
            <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} minChildrenPerLine={12} maxChildrenPerLine={12} columnSpacing={4} rowSpacing={4}>
                {[...(allowNone ? [""] : []), ...icons].map(cell)}
            </Gtk.FlowBox>
            <box spacing={12}>
                <label class="hint" label="Or any name from fonts.google.com/icons" hexpand halign={Gtk.Align.START} />
                <TextField
                    option={option}
                    width={18}
                    placeholder="Icon name"
                    parse={(text) => {
                        const name = text.trim().toLowerCase().replace(/\s+/g, "_")
                        return /^\w*$/.test(name) && (name || allowNone) ? name : null
                    }}
                />
            </box>
        </Disclosure>
    )
}

/** Opens a file dialog. The settings window has to make room, because it covers everything. */
async function choosePicture(): Promise<string | null> {
    closePopup("settings")
    const images = new Gtk.FileFilter({ name: "Pictures" })
    images.add_pixbuf_formats()
    const dialog = new Gtk.FileDialog({ title: "Choose a picture", defaultFilter: images })
    return new Promise((resolve) => {
        dialog.open(null, null, (_, res) => {
            let path: string | null = null
            try {
                path = dialog.open_finish(res)?.get_path() ?? null
            } catch {
                /* cancelled */
            }
            openPopup("settings")
            resolve(path)
        })
    })
}

/** A picture for a background: none, the wallpaper, one from the wallpaper list or any file. */
export function ImageRow({ title, image, strength }: { title: string; image: Option<string>; strength: Option<number> }) {
    const chip = (id: string, label: string) => (
        <button class={image.get((v) => `chip ${v === id ? "active" : ""}`)} onClicked={() => image.set(id)}>
            <label label={label} />
        </button>
    )
    const name = (v: string) => (!v ? "None" : v === "wallpaper" ? "Wallpaper" : (v.split("/").pop() ?? v))
    return (
        <Disclosure
            title={title}
            end={(<label class="row-value" label={image.get(name)} ellipsize={3} maxWidthChars={28} />) as JSX.Element}
            onOpen={refreshWallpapers}
        >
            <box spacing={6}>
                {chip("", "None")}
                {chip("wallpaper", "Current wallpaper")}
                <button class="chip" onClicked={() => choosePicture().then((path) => path && image.set(path))}>
                    <label label="Choose a file…" />
                </button>
            </box>
            <Flow items={wallpapers} minPerLine={8} perLine={8}>
                {(path) => (
                    <button
                        class={image.get((v) => `picture-choice ${v === path ? "active" : ""}`)}
                        css={`background-image: url("file://${encodeURI(thumbnail(path))}");`}
                        heightRequest={44}
                        tooltipText={name(path)}
                        onClicked={() => image.set(path)}
                    />
                )}
            </Flow>
            <SliderRow title="Strength" option={strength} min={0.05} max={1} step={0.05} format={percent} visible={image.get((v) => v !== "")} />
        </Disclosure>
    )
}

/** Switches and arrows for a setting that lists what is shown, in order. */
export function OrderRows({ option, parts }: { option: Option<string[]>; parts: Part[] }) {
    const info = (id: string) => parts.find((p) => p.id === id)!
    const known = option.get((ids) => ids.filter((id) => parts.some((p) => p.id === id)))
    const rows = known((ids) => [...ids, ...parts.map((p) => p.id).filter((id) => !ids.includes(id))])
    const move = (id: string, by: number) => {
        const ids = [...known.peek()]
        const from = ids.indexOf(id)
        ids.splice(from + by, 0, ...ids.splice(from, 1))
        option.set(ids)
    }
    const arrow = (id: string, by: number, icon: string, tooltip: string) => (
        <button
            class="icon-button small"
            tooltipText={tooltip}
            valign={Gtk.Align.CENTER}
            visible={known((ids) => ids.includes(id))}
            sensitive={known((ids) => ids[by < 0 ? 0 : ids.length - 1] !== id)}
            onClicked={() => move(id, by)}
        >
            <Icon name={icon} size={20} />
        </button>
    )
    return (
        <box class="order-rows" orientation={Gtk.Orientation.VERTICAL} spacing={4}>
            <For each={rows}>
                {(id: string) => (
                    <box class="order-row" spacing={10}>
                        <Icon name={info(id).icon} size={18} class={"dim"} />
                        <label label={info(id).label} hexpand halign={Gtk.Align.START} />
                        {arrow(id, -1, "arrow_upward", "Move up")}
                        {arrow(id, 1, "arrow_downward", "Move down")}
                        <switch
                            valign={Gtk.Align.CENTER}
                            active={known((ids) => ids.includes(id))}
                            onNotifyActive={(self) => {
                                const ids = known.peek()
                                if (self.active === ids.includes(id)) return
                                option.set(self.active ? [...ids, id] : ids.filter((x) => x !== id))
                            }}
                        />
                    </box>
                )}
            </For>
        </box>
    )
}

/** Chips to turn parts on and off; the option holds the ones that are off. */
export function PartsRow({
    title,
    hint,
    option,
    parts,
}: {
    title: string
    hint?: string
    option: Option<string[]>
    parts: { id: string; label: string }[]
}) {
    const toggle = (id: string) => {
        const off = option.peek()
        option.set(off.includes(id) ? off.filter((x) => x !== id) : [...off, id])
    }
    return (
        <Block title={title} hint={hint}>
            <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} maxChildrenPerLine={6} columnSpacing={6} rowSpacing={6}>
                {parts.map((p) => {
                    const on = createComputed(() => !option().includes(p.id))
                    return (
                        <button class={on((o) => `chip ${o ? "active" : ""}`)} onClicked={() => toggle(p.id)}>
                            <label label={p.label} />
                        </button>
                    )
                })}
            </Gtk.FlowBox>
        </Block>
    )
}
