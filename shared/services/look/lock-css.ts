// Turns the options of the lock screen into styles. What is always the same is in styles/windows/_lock.scss.
import { contrast, parseHex } from "../../lib/color"
import { settings } from "../../settings/options"
import { palette } from "./palette"

const FIELDS = {
    filled: (color: string) => `background-color: ${color};`,
    outline: () => "background-color: transparent; border-width: 2px;",
    underline: () => "background-color: transparent; border-style: none none solid none; border-width: 2px; border-radius: 0;",
}

export function lockCss() {
    const l = settings.lock
    const colors = palette.peek()
    const px = (value: number) => `${Number(value)}px`
    const own = (value: string) => parseHex(value)
    const rule = (selector: string, ...body: (string | false | null)[]) => `${selector} { ${body.filter(Boolean).join(" ")} }`

    const back = own(l.color.peek()) ?? colors.surface_dim ?? "#101010"
    const back2 = own(l.color2.peek())
    const blur = l.picture.peek() === "" ? 0 : l.blur.peek()
    // The picture is set on the widget itself, so it comes before this gradient.
    const background = rule(
        ".lock-background",
        `background-color: ${back};`,
        back2 && `background-image: linear-gradient(to bottom, ${back}, ${back2});`,
        // Bigger than the screen, because the blur fades out at the edges.
        blur > 0 ? `filter: blur(${px(blur)}); margin: ${px(-2 * blur)};` : "filter: none;",
    )

    const text = own(l.textColor.peek())
    const clock = own(l.clockColor.peek()) ?? text
    const font = l.clockFont.peek().replace(/["\\;{}]/g, "").trim()
    const button = own(l.buttonColor.peek()) ?? colors.primary ?? "#8ab4f8"
    const onButton = contrast("#ffffff", button) > contrast("#101010", button) ? "#ffffff" : "#101010"
    const field = `alpha(${own(l.fieldColor.peek()) ?? colors.surface_container_high ?? "#202020"}, ${Number(l.fieldOpacity.peek())})`
    const fieldText = own(l.fieldText.peek()) ?? (l.fieldStyle.peek() === "filled" ? (colors.on_surface ?? "#ffffff") : (text ?? "#ffffff"))
    const line = l.fieldStyle.peek() === "filled" ? null : `border-color: ${own(l.fieldColor.peek()) ?? `alpha(${fieldText}, 0.6)`};`
    const radius = px(l.fieldRadius.peek())
    const size = px(l.avatarSize.peek())
    return [
        background,
        rule(".lock-scrim", `background-color: rgba(0, 0, 0, ${Number(l.darkness.peek())});`),
        text && rule(".lock-date, .lock-text, .lock-user", `color: ${text};`),
        rule(
            ".lock-time",
            `font-size: ${px(l.clockSize.peek())}; font-weight: ${Number(l.clockWeight.peek())}; line-height: ${l.clockStyle.peek() === "stacked" ? 0.8 : 1};`,
            clock && `color: ${clock};`,
            font && `font-family: "${font}";`,
        ),
        rule(".lock-date", `font-size: ${px(l.dateSize.peek())};`),
        rule(".lock-avatar, .lock-avatar .lock-avatar-img", `min-width: ${size}; min-height: ${size};`),
        rule(".lock-avatar .lock-avatar-icon", `font-size: ${px(l.avatarSize.peek() / 2)};`),
        rule(
            ".lock-entry-box",
            `min-width: ${px(l.fieldWidth.peek() - 22)}; border-radius: ${radius}; color: ${fieldText};`,
            line,
            FIELDS[l.fieldStyle.peek()]?.(field) ?? FIELDS.filled(field),
        ),
        rule(".lock-entry-box .lock-entry", `color: ${fieldText};`),
        rule(".lock-entry-box .lock-submit", `background-color: ${button}; color: ${onButton}; border-radius: ${px(Math.max(0, l.fieldRadius.peek() - 5))};`),
    ]
        .filter(Boolean)
        .join("\n")
}
