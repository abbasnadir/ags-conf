// Row to pick a color.
import { Gtk } from "ags/gtk4"
import { parseHex } from "../../../shared/lib/color"
import { Option } from "../../../shared/settings/store"
import { TextField } from "./controls"
import { Disclosure, Visible } from "./layout"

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
    visible = true,
}: {
    title: string
    hint?: string
    option: Option<string>
    allowNone?: boolean
    visible?: Visible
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
            visible={visible}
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
