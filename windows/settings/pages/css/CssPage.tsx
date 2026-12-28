// Customize > Custom CSS.
import { Gtk } from "ags/gtk4"
import { For, With } from "gnim"
import { runTool } from "../../../../shared/lib/tools"
import { timeout } from "../../../../shared/lib/util"
import {
    addStyle,
    CSS_DIR,
    moveStyle,
    problems,
    removeStyle,
    setStyleOn,
    styleName,
} from "../../../../shared/services/look/custom-css"
import { closePopup } from "../../../../shared/services/popups"
import { Icon } from "../../../../shared/ui/Icon"
import { tell } from "../../feedback"
import { goTo } from "../../nav"
import { SwitchRow } from "../../rows/controls"
import { Block, Page, Row, Section } from "../../rows/layout"
import { Editor } from "./Editor"
import { EXAMPLES } from "./docs"
import { css, selected } from "./state"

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
            <button class="disclosure" hexpand onClicked={() => goTo(`css/${file}`)}>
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
            <button class="icon-button small" tooltipText="Move to trash" valign={Gtk.Align.CENTER} onClicked={() => (removeStyle(file), tell(`“${styleName(file)}” is in the trash`))}>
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
        goTo(`css/${addStyle(name)}`)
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
                                <button class="chip" tooltipText={e.css.trim()} onClicked={() => (addStyle(e.title, e.css), tell(`“${e.title}” added to your styles`))}>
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
                <With value={selected}>{(file) => file && <Editor file={file} />}</With>
            </box>
        </box>
    )
}
