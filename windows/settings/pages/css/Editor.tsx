// Text editor for one style.
import { Gtk } from "ags/gtk4"
import { createState, onCleanup, createComputed } from "gnim"
import { timeout } from "../../../../shared/lib/util"
import {
    outsideEdit,
    problems,
    setStyleText,
    slowParts,
    styleName,
    styleText,
} from "../../../../shared/services/look/custom-css"
import { settings } from "../../../../shared/settings/options"
import { goBack } from "../../nav"
import { Block, Page, Section } from "../../rows/layout"
import { Reference } from "./Reference"
import { css, selected } from "./state"

/** With line numbers and colors when gtksourceview5 is installed. */
async function createEditor(): Promise<Gtk.TextView> {
    try {
        const { default: Source } = await import("gi://GtkSource?version=5")
        const buffer = new Source.Buffer({
            language: Source.LanguageManager.get_default().get_language("css"),
            styleScheme: Source.StyleSchemeManager.get_default().get_scheme(
                settings.theme.mode.peek() === "dark" ? "Adwaita-dark" : "Adwaita",
            ),
        })
        return new Source.View({ buffer, showLineNumbers: true, autoIndent: true, insertSpacesInsteadOfTabs: true, tabWidth: 4 })
    } catch {
        return new Gtk.TextView()
    }
}

export function Editor({ file }: { file: string }) {
    let view: Gtk.TextView | null = null
    const [text, setText] = createState(styleText(file))

    const showText = () => {
        if (view && view.buffer.text !== styleText(file)) view.buffer.text = styleText(file)
    }
    onCleanup(outsideEdit.subscribe(() => outsideEdit.peek().file === file && showText()))

    const setup = (scroller: Gtk.ScrolledWindow) => {
        createEditor().then((editor) => {
            // closed again while GtkSource was loading
            if (selected.peek() !== file) return
            view = editor
            editor.add_css_class("css-editor")
            editor.monospace = true
            editor.topMargin = editor.bottomMargin = editor.leftMargin = editor.rightMargin = 8
            showText()
            editor.buffer.connect("changed", () => {
                setText(editor.buffer.text)
                setStyleText(file, editor.buffer.text)
            })
            scroller.set_child(editor)
        })
    }

    const pick = (code: string) => {
        if (!view) return
        const { buffer } = view
        const isRule = !/^(var|alpha|mix)\(|^:|;$/.test(code)
        if (isRule) {
            const gap = !buffer.text.trim() ? "" : buffer.text.endsWith("\n") ? "\n" : "\n\n"
            buffer.insert(buffer.get_end_iter(), `${gap}${code} {\n    \n}\n`, -1)
            const cursor = buffer.get_end_iter()
            cursor.backward_chars(3)
            buffer.place_cursor(cursor)
        } else {
            buffer.insert_at_cursor(code, -1)
        }
        view.grab_focus()
        const target = view
        timeout(50, () => target.scroll_to_mark(buffer.get_insert(), 0.05, false, 0, 0))
    }

    const state = createComputed(() => {
        const errors = problems()[file] ?? []
        const slow = slowParts(text())
        return { errors, slow, off: !css.enabled() || !css.styles().find((s) => s.file === file)?.on }
    })

    return (
        <Page title={styleName(file)} onBack={goBack}>
            <Reference onPick={pick} />
            <Section title="Style" hint="Saved and shown while you type">
                <Block>
                    <label
                        class="error-text"
                        xalign={0}
                        wrap
                        visible={state((s) => s.errors.length > 0)}
                        label={state((s) => s.errors.slice(0, 5).join("\n"))}
                    />
                    <label
                        class="hint"
                        xalign={0}
                        wrap
                        visible={state((s) => s.slow.length > 0)}
                        label={state((s) => s.slow.join("\n"))}
                    />
                    <label class="hint" xalign={0} visible={state((s) => s.off)} label="This style is switched off." />
                    <scrolledwindow class="css-editor-frame" heightRequest={250} $={setup} />
                </Block>
            </Section>
        </Page>
    )
}
