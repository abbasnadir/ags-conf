// Text editor for one style.
import { Gtk } from "ags/gtk4"
import { createState, onCleanup, createComputed, For } from "gnim"
import { downloadAll, siteOf, WebFile, webFileChanges, webFileProblems, webFileSize } from "../../../../shared/lib/web-files"
import { timeout } from "../../../../shared/lib/util"
import {
    allWebFiles,
    kindOf,
    LISTS,
    fileOf,
    outsideEdit,
    problems,
    setStyleText,
    StyleId,
    styleName,
    styleText,
    unusedWebFiles,
} from "../../../../shared/services/look/custom-css"
import { settings } from "../../../../shared/settings/options"
import { Icon } from "../../../../shared/ui/Icon"
import { tell } from "../../feedback"
import { goBack } from "../../nav"
import { Block, Page, Row, Section } from "../../rows/layout"
import { findFromSettings } from "./Finder"
import { hintsFor } from "./hints"
import { Reference } from "./Reference"
import { chosen, css, selected, setChosen } from "./state"
import { askForWeb, deleteUnused, forgetWebFile, missing, waitToAsk } from "./web"
import { WEB_KINDS } from "./WebQuestion"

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

/** With as many letters as GTK counts, for which an emoji is one and not two. */
const textIn = (buffer: Gtk.TextBuffer) => buffer.text.replace(/[\u{10000}-\u{10ffff}]/gu, "_")

/** Whether the cursor is in a web address, which may not be finished */
function isInAddress(buffer: Gtk.TextBuffer) {
    const before = textIn(buffer).slice(0, buffer.cursorPosition)
    return /https?:[^\s"')]*$/i.test(before.slice(before.lastIndexOf("\n") + 1))
}

/** Where a state such as :hover goes: right after the selector of the rule at the cursor. -1 = there is none. */
export function stateAt(text: string, cursor: number) {
    // Comments keep their length, so that the places stay right.
    const code = text.replace(/\/\*[^]*?\*\//g, (c) => " ".repeat(c.length))
    const before = code.slice(0, cursor)
    const start = before.lastIndexOf("{")
    if (start <= before.lastIndexOf("}") && /[\w)\]-]$/.test(before)) return cursor
    return start < 0 ? -1 : code.slice(0, start).trimEnd().length
}

const sizeOf = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)

/** For the files of addresses that were changed or deleted */
export function UnusedFiles() {
    const count = (n: number) => (n === 1 ? "1 file" : `${n} files`)
    return (
        <Row
            title="Files that you no longer use"
            hint={unusedWebFiles(({ names, size }) => `${count(names.length)}, ${sizeOf(size)}. The shell deletes files that no style uses the next time it starts.`)}
            visible={unusedWebFiles(({ names }) => names.length > 0)}
        >
            <button
                class="pill-button"
                valign={Gtk.Align.CENTER}
                onClicked={() => {
                    const { length } = unusedWebFiles.peek().names
                    deleteUnused()
                    tell(`${count(length)} deleted`)
                }}
            >
                <label label="Delete" />
            </button>
        </Row>
    )
}

/** Files from the web that this style uses. */
function FromWeb({ id }: { id: StyleId }) {
    const files = allWebFiles((all) => all[id] ?? [])
    const waits = missing((all) => all[id] ?? [])
    const again = async (file: WebFile) => {
        await downloadAll([file])
        const problem = webFileProblems.peek()[file.address]
        tell(problem ? `Not downloaded: ${problem}` : "Downloaded again", !!problem)
    }
    const isHere = (file: WebFile) => webFileChanges(() => webFileSize(file.address) !== null)
    const status = (file: WebFile) =>
        createComputed(() => {
            webFileChanges()
            const problem = webFileProblems()[file.address]
            const isWaiting = waits().some((f) => f.address === file.address)
            const size = webFileSize(file.address)
            const state = problem ? `Not downloaded: ${problem}` : isWaiting || size === null ? "Not downloaded" : `${sizeOf(size)} on this PC`
            return `${WEB_KINDS[file.kind].label} from ${siteOf(file.address)}. ${state}`
        })
    return (
        <Section title="From the web" visible={createComputed(() => files().length > 0 || unusedWebFiles().names.length > 0)}>
            <box orientation={Gtk.Orientation.VERTICAL}>
                <For each={files}>
                    {(file: WebFile) => (
                        <box class="settings-row" spacing={8}>
                            <Icon name={WEB_KINDS[file.kind].icon} size={20} class="dim" />
                            <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                                <label label={file.address} tooltipText={file.address} xalign={0} ellipsize={2} />
                                <label class="hint" label={status(file)} xalign={0} wrap />
                            </box>
                            <box visible={isHere(file)} valign={Gtk.Align.CENTER}>
                                <button class="icon-button small" tooltipText="Download again" onClicked={() => again(file)}>
                                    <Icon name="refresh" size={18} />
                                </button>
                                <button class="icon-button small" tooltipText="Delete from this PC" onClicked={() => forgetWebFile(file)}>
                                    <Icon name="delete" size={18} />
                                </button>
                            </box>
                        </box>
                    )}
                </For>
            </box>
            <Row title="You haven't downloaded all files yet" visible={waits((w) => w.length > 0)}>
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => askForWeb(id)}>
                    <label label="Show files" />
                </button>
            </Row>
            <UnusedFiles />
        </Section>
    )
}

export function Editor({ id }: { id: StyleId }) {
    let view: Gtk.TextView | null = null
    const [text, setText] = createState(styleText(id))

    const showText = () => {
        if (view && view.buffer.text !== styleText(id)) view.buffer.text = styleText(id)
    }
    onCleanup(outsideEdit.subscribe(() => outsideEdit.peek().id === id && showText()))

    const setup = (scroller: Gtk.ScrolledWindow) => {
        createEditor().then((editor) => {
            // closed again while GtkSource was loading
            if (selected.peek() !== id) return
            view = editor
            editor.add_css_class("css-editor")
            editor.monospace = true
            editor.topMargin = editor.bottomMargin = editor.leftMargin = editor.rightMargin = 8
            showText()
            // Several letters at once were pasted or dropped, so they are finished.
            let typing = true
            editor.buffer.connect("insert-text", (_, __, added: string) => void (typing = [...added].length < 2))
            editor.buffer.connect("changed", () => {
                waitToAsk(!typing ? 0 : isInAddress(editor.buffer) ? 2500 : 700)
                setText(editor.buffer.text)
                setStyleText(id, editor.buffer.text, typing)
                typing = true
            })
            scroller.set_child(editor)
            takeChosen()
        })
    }

    const pick = (code: string) => {
        if (!view) return
        const { buffer } = view
        if (code.startsWith(":")) {
            const at = stateAt(textIn(buffer), buffer.cursorPosition)
            if (at < 0) return tell("Click a name first, then its state", true)
            buffer.place_cursor(buffer.get_iter_at_offset(at))
        }
        const isRule = !/^(var|alpha|mix)\(|^[:%[]|;$/.test(code)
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

    // Something was chosen on the screen for this style.
    const takeChosen = () => {
        const asked = chosen.peek()
        if (!view || asked?.id !== id) return
        setChosen(null)
        pick(asked.code)
    }
    onCleanup(chosen.subscribe(takeChosen))

    const state = createComputed(() => {
        const errors = problems()[id] ?? []
        const hints = hintsFor(text())
        return { errors, hints, off: !css.enabled() || !LISTS[kindOf(id)]().find((s) => s.file === fileOf(id))?.on }
    })

    return (
        <Page title={styleName(id)} onBack={goBack}>
            <label
                class="hint"
                xalign={0}
                wrap
                visible={kindOf(id) === "shared"}
                label="You can't use files or the web in a shared style. If you need them, go back and click “Make it mine”."
            />
            <Reference
                onPick={pick}
                onFind={() =>
                    findFromSettings((code) => {
                        setChosen({ id, code })
                        return `css/${id}`
                    })
                }
            />
            <Section title="Style" hint="Your changes are saved while you type.">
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
                        visible={state((s) => s.hints.length > 0)}
                        label={state((s) => s.hints.join("\n"))}
                    />
                    <label class="hint" xalign={0} visible={state((s) => s.off)} label="You can't see this style, because it is turned off." />
                    <scrolledwindow class="css-editor-frame" heightRequest={250} $={setup} />
                </Block>
            </Section>
            {kindOf(id) === "own" && <FromWeb id={id} />}
        </Page>
    )
}
