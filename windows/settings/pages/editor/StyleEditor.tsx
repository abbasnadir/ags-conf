// Text editor for one style.
import { Gtk } from "ags/gtk4"
import { createState, onCleanup, createComputed, For } from "gnim"
import { downloadAll, siteOf, WebFile, webFileChanges, webFileProblems, webFileSize } from "../../../../shared/lib/web-files"
import { timeout } from "../../../../shared/lib/util"
import {
    allWebFiles,
    isEditable,
    isInUse,
    kindOf,
    outsideEdit,
    problems,
    setStyleText,
    StyleId,
    styleName,
    styleText,
    themeOf,
    titleOf,
    unusedWebFiles,
} from "../../../../shared/services/look/custom-css"
import { picturesOf, READY_THEMES } from "../../../../shared/services/look/ready-themes"
import { folderThemes, isChanges, STYLE, themeChanges } from "../../../../shared/services/look/theme-folders"
import { allowed } from "../../../../shared/lib/allowed"
import { settings } from "../../../../shared/settings/options"
import { Flow } from "../../../../shared/ui/Flow"
import { Icon } from "../../../../shared/ui/Icon"
import { tell } from "../../feedback"
import { goBack } from "../../nav"
import { choosePicture } from "../../rows/ImageRow"
import { Block, Page, Row, Section } from "../../rows/layout"
import { addThemePicture, changeMainStyle } from "../theme/own-themes"
import { ExamplesRow } from "./Examples"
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
function stateAt(text: string, cursor: number) {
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

/** The one that a theme is built on. A ready-made theme has no other. */
const isMainStyle = (id: StyleId) => kindOf(id) === "theme" && (!themeOf(id) || id.endsWith(`/${STYLE}`))

/** The pictures of the theme that a style belongs to, the only ones that it can use */
function Pictures({ id, onPick }: { id: StyleId; onPick: (code: string) => void }) {
    const pictures = createComputed(() => {
        folderThemes()
        themeChanges()
        const theme = themeOf(id)
        const ready = theme && isChanges(theme) ? READY_THEMES.find((t) => t.folder === theme.name) : undefined
        return theme ? [...new Set([...theme.pictures, ...(ready ? picturesOf(ready) : [])])] : []
    })
    // Styles name pictures as seen from their own folder.
    const pick = (name: string) => onPick(`url("${isMainStyle(id) ? "" : "../"}${name}")`)
    const add = async () => {
        const [theme, path] = [themeOf(id), await choosePicture()]
        const name = theme && path && (await addThemePicture(isChanges(theme) ? titleOf(theme) : theme.place, path))
        if (name) pick(name)
    }
    return (
        <Section folded title="Pictures of this theme" hint="A style of a theme can't use the web or other files. You can click a picture to add it to your style.">
            <Block>
                <Flow items={pictures} perLine={8}>
                    {(name) => (
                        <button class="chip" onClicked={() => pick(name)}>
                            <label label={name.replace("pictures/", "")} ellipsize={3} maxWidthChars={24} />
                        </button>
                    )}
                </Flow>
                <button class="pill-button" halign={Gtk.Align.START} onClicked={() => void add()}>
                    <label label="Add a picture…" />
                </button>
            </Block>
        </Section>
    )
}

export function StyleEditor({ id }: { id: StyleId }) {
    const isForAll = kindOf(id) === "own"
    const isMain = isMainStyle(id)
    const theme = themeOf(id)
    const ready = !isForAll && !theme
    const editable = createComputed(() => {
        allowed()
        folderThemes()
        themeChanges()
        return isEditable(id)
    })
    let view: Gtk.TextView | null = null
    const [text, setText] = createState(styleText(id))

    const showText = () => {
        // What was typed just now isn't in there yet, and files are read without empty lines at their end.
        if (view && !waiting && view.buffer.text.trim() !== styleText(id).trim()) view.buffer.text = styleText(id)
    }

    let waiting = false
    /** Several letters at once were pasted or dropped, so they are finished. */
    let pasted = false
    /** Takes over the text. A paste comes in many pieces, one for each color, so this waits until all of them are there. */
    const take = () => {
        if (!view || !waiting) return
        const { buffer } = view
        waitToAsk(pasted ? 0 : isInAddress(buffer) ? 2500 : 700)
        waiting = false
        setText(buffer.text)
        setStyleText(id, buffer.text, !pasted)
        pasted = false
    }
    onCleanup(take)
    onCleanup(outsideEdit.subscribe(() => outsideEdit.peek().includes(id) && showText()))
    if (!isForAll) for (const themes of [folderThemes, themeChanges]) onCleanup(themes.subscribe(showText))
    onCleanup(editable.subscribe(() => view && (view.editable = editable.peek())))

    const setup = (scroller: Gtk.ScrolledWindow) => {
        createEditor().then((editor) => {
            // closed again while GtkSource was loading
            if (selected.peek() !== id) return
            view = editor
            editor.add_css_class("css-editor")
            editor.monospace = true
            editor.editable = editable.peek()
            editor.topMargin = editor.bottomMargin = editor.leftMargin = editor.rightMargin = 8
            showText()
            editor.buffer.connect("insert-text", (_, __, added: string) => void (pasted ||= [...added].length > 1))
            editor.buffer.connect("changed", () => {
                if (waiting) return
                waiting = true
                timeout(10, take)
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
        const isRule = !/^(var|alpha|mix|url)\(|^[:%[]|;$/.test(code)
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
        return { errors, hints: editable() ? hints : [] }
    })

    const inUse = isInUse(id)
    const whyHidden = createComputed(() =>
        !css.enabled() && (isForAll || themeOf(id)) ? "custom CSS is turned off" : isForAll ? "it is turned off" : "you use another theme",
    )

    return (
        <Page title={isMain ? "Main style" : styleName(id)} hint={isForAll ? "For all themes" : `For the theme “${theme ? titleOf(theme) : styleName(id)}”`} onBack={goBack}>
            <box visible={editable}>
                <Reference
                    onPick={pick}
                    onFind={() =>
                        findFromSettings((code) => {
                            setChosen({ id, code })
                            return `theme/${id}`
                        })
                    }
                />
            </box>
            <box visible={editable}>{themeOf(id) ? <Pictures id={id} onPick={pick} /> : <box />}</box>
            <box visible={editable}>
                <Section>
                    <ExamplesRow />
                </Section>
            </box>
            <Section visible={ready}>
                <Row title="This style comes with the shell" hint="The theme can use your own version instead. Delete your version to get this one back.">
                    <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => void changeMainStyle(styleName(id))}>
                        <label label="Make my own version" />
                    </button>
                </Row>
            </Section>
            <Section title="Style" hint={editable((e) => (e ? "Your changes are saved while you type." : "You can only look at this style."))}>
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
                    <label class="hint" xalign={0} visible={inUse((on) => !on)} label={whyHidden((why) => `You can't see this style on the screen, because ${why}.`)} />
                    <scrolledwindow class="css-editor-frame" heightRequest={editable((e) => (e ? 250 : 420))} $={setup} />
                </Block>
            </Section>
            {isForAll && <FromWeb id={id} />}
        </Page>
    )
}
