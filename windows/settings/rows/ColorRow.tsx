// Row to pick a color.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed } from "gnim"
import { parseHex } from "../../../shared/lib/color"
import { Option } from "../../../shared/settings/store"
import { TextField } from "./controls"
import { Disclosure, Visible } from "./layout"

export const SWATCHES = [
    "#ef5350", "#ff7043", "#ffb300", "#c0ca33", "#66bb6a", "#26a69a",
    "#29b6f6", "#5c7cfa", "#9575cd", "#ec407a", "#8d6e63", "#90a4ae",
]

/**
 * A color, or "" for the usual one: that of the theme, or what `usual` says. With `allowNone` it can also be "none".
 */
export function ColorRow({
    title,
    hint,
    option,
    usual = "Theme",
    usualColor,
    allowNone = false,
    visible = true,
}: {
    title: string
    hint?: string
    option: Option<string>
    usual?: string
    /** shown next to `usual` */
    usualColor?: Accessor<string>
    allowNone?: boolean
    visible?: Visible
}) {
    const special = (id: string, label: string) => (
        <button class={option.get((v) => `chip ${v === id ? "active" : ""}`)} onClicked={() => option.set(id)}>
            <label label={label} />
        </button>
    )
    const shown = createComputed(() => option() || usualColor?.() || "")
    return (
        <Disclosure
            title={title}
            hint={hint}
            visible={visible}
            end={
                (
                    <box spacing={8}>
                        <box
                            class="color-dot"
                            valign={Gtk.Align.CENTER}
                            visible={shown((v) => v.startsWith("#"))}
                            css={shown((v) => (v.startsWith("#") ? `background-color: ${v};` : ""))}
                        />
                        <label class="row-value" label={option.get((v) => (v === "" ? usual : v === "none" ? "None" : v))} />
                    </box>
                ) as JSX.Element
            }
        >
            <box spacing={6}>
                {special("", usual)}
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
