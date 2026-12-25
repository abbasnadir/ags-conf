import { Gtk } from "ags/gtk4"
import { createState, onCleanup, createComputed, For, With } from "gnim"
import docs from "inline:../../docs/css.md"
import { runTool } from "../../shared/lib/tools"
import { timeout } from "../../shared/lib/util"
import {
    addStyle,
    CSS_DIR,
    moveStyle,
    outsideEdit,
    problems,
    removeStyle,
    setStyleOn,
    setStyleText,
    slowParts,
    styleName,
    styleText,
} from "../../shared/services/look/custom-css"
import { closePopup } from "../../shared/services/popups"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { Block, Page, Row, Section, SwitchRow } from "./common"

const { css } = settings

/** Style on the detail screen */
const [selected, setSelected] = createState<string | null>(null)

/** Leaves the detail screen; false when there was none. */
export function closeStyle() {
    const open = selected.peek() !== null
    setSelected(null)
    return open
}

// ---------------------------------------------------------------- reference, from docs/css.md

type Group = { title: string; text: string; entries: { code: string; text: string }[] }

function parseDocs(md: string) {
    const groups: Group[] = []
    const examples: { title: string; css: string }[] = []
    let code: string[] | null = null
    for (const line of md.split("\n")) {
        const group = groups[groups.length - 1]
        if (line.startsWith("```")) {
            if (code && examples.length) examples[examples.length - 1].css = code.join("\n") + "\n"
            code = code ? null : []
        } else if (code) code.push(line)
        else if (line.startsWith("### ")) examples.push({ title: line.slice(4), css: "" })
        else if (line.startsWith("## ")) groups.push({ title: line.slice(3), text: "", entries: [] })
        else if (group) {
            const row = line.match(/^\| `(.+?)` \| (.+) \|$/)
            if (row) group.entries.push({ code: row[1], text: row[2] })
            else if (line && !line.startsWith("|")) group.text += `${line} `
        }
    }
    return { groups: groups.filter((g) => g.entries.length), examples }
}

const { groups: GROUPS, examples: EXAMPLES } = parseDocs(docs)

function Reference({ onPick }: { onPick: (code: string) => void }) {
    const [query, setQuery] = createState("")
    const matches = (text: string) => query((q) => text.toLowerCase().includes(q))
    return (
        <Section title="What you can change" hint="Click a line to add it to your style below">
            <Block>
                <entry
                    placeholderText="Search, e.g. clock, hover or color"
                    onNotifyText={(self) => setQuery(self.text.trim().toLowerCase())}
                />
                <scrolledwindow class="css-reference" heightRequest={200} hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                    <box orientation={Gtk.Orientation.VERTICAL}>
                        {GROUPS.map((g) => {
                            const all = [g.title, ...g.entries.map((e) => `${e.code} ${e.text}`)].join("\n")
                            return (
                                <box orientation={Gtk.Orientation.VERTICAL} visible={matches(all)}>
                                    <label class="css-group" label={g.title} xalign={0} />
                                    {g.text && <label class="hint css-group-text" label={g.text.trim()} xalign={0} wrap />}
                                    {g.entries.map((e) => (
                                        <button
                                            class="css-entry"
                                            visible={matches(`${g.title} ${e.code} ${e.text}`)}
                                            onClicked={() => onPick(e.code)}
                                        >
                                            <box spacing={12} homogeneous>
                                                <label class="css-code" label={e.code} tooltipText={e.code} xalign={0} ellipsize={3} />
                                                <label class="hint" label={e.text} xalign={0} wrap />
                                            </box>
                                        </button>
                                    ))}
                                </box>
                            )
                        })}
                    </box>
                </scrolledwindow>
            </Block>
        </Section>
    )
}

// ---------------------------------------------------------------- editor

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

function Detail({ file }: { file: string }) {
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
        <Page title={styleName(file)} onBack={closeStyle}>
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

// ---------------------------------------------------------------- page

function StyleRow({ file }: { file: string }) {
    const on = css.styles.get((list) => list.find((s) => s.file === file)?.on ?? false)
    return (
        <box class="settings-row" spacing={8}>
            <switch
                valign={Gtk.Align.CENTER}
                tooltipText="Use this style"
                active={on}
                onNotifyActive={(self) => self.active !== on.peek() && setStyleOn(file, self.active)}
            />
            <button class="disclosure" hexpand onClicked={() => setSelected(file)}>
                <box spacing={10}>
                    <label class="settings-title" label={styleName(file)} hexpand xalign={0} ellipsize={3} marginStart={8} />
                    <label
                        class="error-text"
                        visible={problems((p) => !!p[file])}
                        label={problems((p) => `${p[file]?.length ?? 0} problem${p[file]?.length === 1 ? "" : "s"}`)}
                    />
                    <label class="row-value" label="Edit" />
                    <Icon name="chevron_right" size={20} class="dim" />
                </box>
            </button>
            <button class="icon-button small" tooltipText="Earlier" valign={Gtk.Align.CENTER} onClicked={() => moveStyle(file, -1)}>
                <Icon name="arrow_upward" size={18} />
            </button>
            <button class="icon-button small" tooltipText="Later" valign={Gtk.Align.CENTER} onClicked={() => moveStyle(file, 1)}>
                <Icon name="arrow_downward" size={18} />
            </button>
            <button class="icon-button small" tooltipText="Move to trash" valign={Gtk.Align.CENTER} onClicked={() => removeStyle(file)}>
                <Icon name="delete" size={18} />
            </button>
        </box>
    )
}

function AddStyle() {
    let entry: Gtk.Entry
    const add = () => {
        const name = entry.text.trim()
        if (!name) return entry.grab_focus()
        setSelected(addStyle(name))
        entry.text = ""
    }
    return (
        <box class="settings-row" spacing={6}>
            <entry hexpand placeholderText="New style, e.g. My clock" $={(self) => (entry = self)} onActivate={add} />
            <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={add}>
                <label label="Add" />
            </button>
        </box>
    )
}

export default function CssPage() {
    const inspect = () => {
        closePopup("settings")
        timeout(300, () => Gtk.Window.set_interactive_debugging(true))
    }
    return (
        <box>
            <Page
                title="Custom CSS"
                hint="Change the look of any part of the shell with your own rules"
                visible={selected((s) => s === null)}
            >
                <Section title="Your styles" hint="When two styles change the same thing, the lower one wins">
                    <box orientation={Gtk.Orientation.VERTICAL}>
                        <For each={css.styles.get((list) => list.map((s) => s.file))}>{(file: string) => <StyleRow file={file} />}</For>
                    </box>
                    <AddStyle />
                </Section>
                <Section title="Examples" hint="Click one to add it as a new style">
                    <Block>
                        <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} maxChildrenPerLine={4} columnSpacing={6} rowSpacing={6}>
                            {EXAMPLES.map((e) => (
                                <button class="chip" tooltipText={e.css.trim()} onClicked={() => addStyle(e.title, e.css)}>
                                    <label label={e.title} />
                                </button>
                            ))}
                        </Gtk.FlowBox>
                    </Block>
                </Section>
                <Section title="Tools">
                    <SwitchRow
                        title="Use custom CSS"
                        hint="If a style ever hides this window, run: ags request css off"
                        option={css.enabled}
                    />
                    <Row title="Files" hint="Edit them in your own editor, or drop in styles from others">
                        <button
                            class="pill-button"
                            valign={Gtk.Align.CENTER}
                            onClicked={() => {
                                closePopup("settings")
                                runTool("files", { path: CSS_DIR })
                            }}
                        >
                            <label label="Open folder" />
                        </button>
                    </Row>
                    <Row title="Inspector" hint="Click any part of the shell to see its classes. Slow while it is open">
                        <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={inspect}>
                            <label label="Open" />
                        </button>
                    </Row>
                </Section>
            </Page>
            <box visible={selected((s) => s !== null)} hexpand>
                <With value={selected}>{(file) => file && <Detail file={file} />}</With>
            </box>
        </box>
    )
}
