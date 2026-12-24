import { Gtk } from "ags/gtk4"
import { Accessor, With, createComputed } from "gnim"
import { Option } from "../../lib/settings"
import { parseHex } from "../../lib/color"
import { Icon } from "../../lib/icons"
import { clamp } from "../../lib/util"
import { Segmented } from "../sidebar/common"

type Visible = Accessor<boolean> | boolean
type Child = JSX.Element | JSX.Element[] | false

export function Texts({ title, hint }: { title: string | Accessor<string>; hint?: string | Accessor<string> }) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
            <label class="settings-title" label={title} halign={Gtk.Align.START} />
            {hint && <label class="hint" label={hint} halign={Gtk.Align.START} xalign={0} wrap />}
        </box>
    )
}

export function Section({ title, visible = true, children }: { title: string; visible?: Visible; children?: Child | Child[] }) {
    return (
        <box class="settings-section" orientation={Gtk.Orientation.VERTICAL} spacing={6} visible={visible}>
            <label class="section-label" label={title} halign={Gtk.Align.START} />
            <box class="card" orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                {children}
            </box>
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
        <box spacing={12} visible={visible}>
            <Texts title={title} hint={hint} />
            <switch
                valign={Gtk.Align.CENTER}
                active={option.get}
                onNotifyActive={(self) => self.active !== option.peek() && option.set(self.active)}
            />
        </box>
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
        <box spacing={12} visible={visible}>
            <Texts title={title} hint={hint} />
            <slider
                widthRequest={220}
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
        </box>
    )
}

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
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={6} visible={visible}>
            <Texts title={title} hint={hint} />
            <Segmented options={options} value={option.get} onSelect={option.set} />
        </box>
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
        <box spacing={12} visible={visible}>
            <Texts title={title} hint={hint} />
            <TextField {...field} />
        </box>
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
    children,
}: {
    items: Accessor<string[]>
    perLine: number
    minPerLine?: number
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
                        columnSpacing={6}
                        rowSpacing={6}
                    >
                        {(JSON.parse(k) as string[]).map(children)}
                    </Gtk.FlowBox>
                )}
            </With>
        </box>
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
        <box orientation={Gtk.Orientation.VERTICAL} spacing={6} visible={visible}>
            <Texts title={title} hint={hint} />
            <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} maxChildrenPerLine={8} columnSpacing={6} rowSpacing={6}>
                {options.map((o) => (
                    <button class={option.get((v) => `chip ${v === o.id ? "active" : ""}`)} onClicked={() => option.set(o.id)}>
                        <label label={o.label} />
                    </button>
                ))}
            </Gtk.FlowBox>
        </box>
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
        <box orientation={Gtk.Orientation.VERTICAL} spacing={6}>
            <Texts title={title} hint={hint} />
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
        </box>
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
        <box orientation={Gtk.Orientation.VERTICAL} spacing={6}>
            <box spacing={12}>
                <Texts title={title} hint="Or type any name from fonts.google.com/icons" />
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
            <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} minChildrenPerLine={12} maxChildrenPerLine={12} columnSpacing={4} rowSpacing={4}>
                {[...(allowNone ? [""] : []), ...icons].map(cell)}
            </Gtk.FlowBox>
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
        <box orientation={Gtk.Orientation.VERTICAL} spacing={6}>
            <Texts title={title} hint={hint} />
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
        </box>
    )
}
