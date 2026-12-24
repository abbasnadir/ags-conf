import { Gtk } from "ags/gtk4"
import { Accessor } from "gnim"
import { Option } from "../../lib/settings"
import { clamp } from "../../lib/util"
import { Segmented } from "../sidebar/common"

type Visible = Accessor<boolean> | boolean

function Texts({ title, hint }: { title: string; hint?: string }) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER}>
            <label class="settings-title" label={title} halign={Gtk.Align.START} />
            {hint && <label class="hint" label={hint} halign={Gtk.Align.START} xalign={0} wrap />}
        </box>
    )
}

export function Section({ title, visible = true, children }: { title: string; visible?: Visible; children?: JSX.Element | JSX.Element[] }) {
    return (
        <box class="settings-section" orientation={Gtk.Orientation.VERTICAL} spacing={6} visible={visible}>
            <label class="section-label" label={title} halign={Gtk.Align.START} />
            <box class="card" orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                {children}
            </box>
        </box>
    )
}

export function SwitchRow({ title, hint, option }: { title: string; hint?: string; option: Option<boolean> }) {
    return (
        <box spacing={12}>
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
}: {
    title: string
    hint?: string
    option: Option<T>
    options: { id: T; label: string; icon?: string }[]
}) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={6}>
            <Texts title={title} hint={hint} />
            <Segmented options={options} value={option.get} onSelect={option.set} />
        </box>
    )
}

export const percent = (v: number) => `${Math.round(v * 100)}%`
