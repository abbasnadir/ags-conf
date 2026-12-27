// Row to pick a color.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState } from "gnim"
import { palette } from "../../../shared/services/look/palette"
import { Option } from "../../../shared/settings/store"
import { Lazy } from "../../../shared/ui/Popup"
import { ColorPicker } from "./ColorPicker"
import { Disclosure, Visible } from "./layout"

/**
 * A color, or "" for the default one. With `allowNone` it can also be "none". Where no color is the default,
 * `usual` is "None".
 */
export function ColorRow({
    title,
    hint,
    option,
    usual = "Default",
    usualColor,
    allowNone = false,
    visible = true,
}: {
    title: string
    hint?: string
    option: Option<string>
    usual?: "Default" | "None"
    /** what the default looks like */
    usualColor?: Accessor<string>
    allowNone?: boolean
    visible?: Visible
}) {
    const [opened, setOpened] = createState(false)
    const special = (id: string, label: string) => (
        <button class={option.get((v) => `chip ${v === id ? "active" : ""}`)} valign={Gtk.Align.CENTER} onClicked={() => option.set(id)}>
            <label label={label} />
        </button>
    )
    const shown = createComputed(() => option() || usualColor?.() || "")
    /** The picker needs some color to start from */
    const start = createComputed(() => [shown(), usualColor?.() ?? "", palette().primary ?? ""].find((c) => c.startsWith("#")) ?? "#8ab4f8")
    return (
        <Disclosure
            title={title}
            hint={hint}
            visible={visible}
            onOpen={() => setOpened(true)}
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
            <Lazy when={opened}>
                {() => (
                    <ColorPicker color={start} onPick={option.set}>
                        {special("", usual)}
                        {allowNone ? special("none", "None") : <box visible={false} />}
                    </ColorPicker>
                )}
            </Lazy>
        </Disclosure>
    )
}
