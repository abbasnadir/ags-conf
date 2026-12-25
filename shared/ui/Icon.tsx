// Icons of the shell itself. All names: https://fonts.google.com/icons (Material Symbols Rounded)
import { Accessor } from "gnim"

type IconProps = {
    name: string | Accessor<string>
    size?: number
    fill?: boolean | Accessor<boolean>
    class?: string
    tooltip?: string
}

/** Material Symbols Rounded glyph, the font end-4 uses. Names are ligatures, e.g. "wifi". */
export function Icon({ name, size, fill, class: cls, tooltip }: IconProps) {
    const classes = ["icon", ...(cls ? cls.split(" ") : [])]
    const css = size ? `font-size: ${size}px;` : ""
    if (fill instanceof Accessor) {
        return (
            <label
                class={fill((f) => [...classes, f ? "fill" : ""].join(" "))}
                label={name}
                css={css}
                tooltipText={tooltip}
            />
        )
    }
    return (
        <label
            class={[...classes, fill ? "fill" : ""].join(" ")}
            label={name}
            css={css}
            tooltipText={tooltip}
        />
    )
}
