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

/** Shows line breaks and signs that would hide or turn around a part of a text. */
export const visible = (text: string) =>
    text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (c) => (c === "\n" ? " ⏎ " : `‹U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}›`))
