// Questions about something that could be harmful. Custom CSS is off while one is on the screen, because a style from
// somebody else could hide what it says. For the same reason its colors and font don't come from the theme.
import { Gtk } from "ags/gtk4"
import { createState } from "gnim"

const [shown, setShown] = createState(0)
/** Whether one is on the screen */
export const asking = shown((n) => n > 0)

/** For `$` of something else that nobody may hide or fake. It needs fixed colors too, see styles/shared/_question.scss. */
export function withoutCustomCss(widget: object) {
    const w = widget as Gtk.Widget
    w.connect("map", () => setShown(shown.peek() + 1))
    w.connect("unmap", () => setShown(shown.peek() - 1))
}

/** For `$` of the widget with the question */
export function question(widget: object) {
    ;(widget as Gtk.Widget).add_css_class("question")
    withoutCustomCss(widget)
}

/** Signs that can't be seen, or turn a part of the text around. Some letters are empty too. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u115F\u1160\u3164\uFFA0\u2800]/gu
/** Languages such as Persian and Hindi join or part letters with these, and emoji are made of several. */
const JOINER = /[\u200C\u200D]/
const JOINED = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}\p{Script=Mongolian}\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F]/u

/** Shows line breaks, long gaps and signs that would hide or turn around a part of a text. */
export const visible = (text: string) =>
    text
        .replace(HIDDEN, (c, at: number) => {
            if (c === "\n") return " ⏎ "
            const before = text.slice(Math.max(0, at - 2), at)
            if (JOINER.test(c) && JOINED.test([...before].at(-1) ?? "") && JOINED.test([...text.slice(at + 1, at + 3)][0] ?? "")) return c
            return `‹U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}›`
        })
        .replace(/\p{Zs}{8,}/gu, (gap) => ` ‹${gap.length} spaces› `)
