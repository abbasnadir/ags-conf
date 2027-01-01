// Rows with a control that changes one option.
import { Gtk } from "ags/gtk4"
import { Accessor } from "gnim"
import { clamp, ellipsize } from "../../../shared/lib/util"
import { Option } from "../../../shared/settings/store"
import { Segmented } from "../../../shared/ui/Segmented"
import { tell } from "../feedback"
import { Block, Row, Visible } from "./layout"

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
    max: number | Accessor<number>
    step: number
    format?: (v: number) => string
    visible?: Visible
}) {
    const most = () => (typeof max === "number" ? max : max.peek())
    return (
        <Row title={title} hint={hint} visible={visible}>
            <slider
                widthRequest={240}
                min={min}
                max={max}
                value={option.get}
                onChangeValue={(_s, _scroll, v) => {
                    const value = clamp(Number((Math.round(v / step) * step).toFixed(3)), min, most())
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
    hint?: string | Accessor<string>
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
export const px = (v: number) => `${v} px`
/** For options in milliseconds */
export const seconds = (v: number) => `${v / 1000} s`

/**
 * Text field that saves on Enter, when it loses focus, and with the button that it has while something isn't saved.
 * `parse` returns null for unusable input. `onSaved` replaces the usual message.
 */
export function TextField({
    option,
    placeholder,
    width = 26,
    hexpand = false,
    parse = (text) => text.trim(),
    title,
    onSaved = (text) => tell([title, text ? "saved" : "cleared"].filter(Boolean).join(" ").replace(/^./, (c) => c.toUpperCase())),
}: {
    option: Option<string>
    placeholder?: string | Accessor<string>
    width?: number
    hexpand?: boolean
    parse?: (text: string) => string | null
    title?: string
    onSaved?: (text: string) => void
}) {
    return (
        <entry
            widthChars={width}
            hexpand={hexpand}
            valign={Gtk.Align.CENTER}
            placeholderText={placeholder ?? ""}
            text={option.get}
            $={(self) => {
                const showButton = () => {
                    const saved = self.text === option.peek()
                    if (saved === !self.secondaryIconName) return
                    self.secondaryIconName = saved ? (null as unknown as string) : "object-select-symbolic"
                    self.secondaryIconTooltipText = saved ? "" : "Save (Enter)"
                }
                const commit = () => {
                    const [typed, before] = [self.text, option.peek()]
                    if (typed === before) return
                    const value = parse(typed)
                    if (value !== null && value !== before) option.set(value)
                    self.text = option.peek()
                    showButton()
                    if (option.peek() !== before) onSaved(option.peek())
                    else if (value !== before) tell(typed.trim() ? `You can't use “${ellipsize(typed, 60)}” here` : "You can't leave this empty", true)
                }
                self.connect("notify::text", showButton)
                self.connect("icon-press", commit)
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
            <TextField title={title} {...field} />
        </Row>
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
export function ChipsRow<T extends string>({
    title,
    hint,
    option,
    options,
    visible = true,
}: {
    title: string
    hint?: string
    option: Option<T>
    options: { id: T; label: string }[]
    visible?: Visible
}) {
    return (
        <Block title={title} hint={hint} visible={visible}>
            <Chips option={option as Option<string>} options={options} />
        </Block>
    )
}
