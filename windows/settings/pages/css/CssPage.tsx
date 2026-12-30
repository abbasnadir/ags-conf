// Customize > Custom CSS.
import { Gtk } from "ags/gtk4"
import { For, With } from "gnim"
import { runTool } from "../../../../shared/lib/tools"
import { timeout } from "../../../../shared/lib/util"
import {
    addStyle,
    fileOf,
    isShared,
    kindOf,
    LISTS,
    moveStyle,
    onlyForYou,
    problems,
    removeStyle,
    setStyleOn,
    shareStyle,
    STYLE_DIRS,
    StyleId,
    StyleKind,
    styleName,
    takeStyle,
} from "../../../../shared/services/look/custom-css"
import { closePopup } from "../../../../shared/services/popups"
import { Icon } from "../../../../shared/ui/Icon"
import { tell } from "../../feedback"
import { goTo } from "../../nav"
import { SwitchRow } from "../../rows/controls"
import { Block, Page, Row, Section } from "../../rows/layout"
import { Editor } from "./Editor"
import { EXAMPLES } from "./docs"
import { findFromSettings } from "./Finder"
import { css, selected, setChosen } from "./state"
import { missing } from "./web"

function StyleRow({ id }: { id: StyleId }) {
    const list = LISTS[kindOf(id)]
    const on = list.get((all) => all.find((s) => s.file === fileOf(id))?.on ?? false)
    const isOwn = kindOf(id) === "own"
    const share = () => {
        const { updated } = shareStyle(id)
        const lost = onlyForYou(id)
        const what = updated ? "The shared copy is up to date" : `“${styleName(id)}” is in the shared styles now`
        tell(lost.length ? `${what}. Others only get this after they make it theirs: ${lost.join(", ")}` : what, lost.length > 0)
    }
    const take = () => {
        const taken = takeStyle(id)
        tell(`“${styleName(taken)}” is yours now. The shared one is switched off`)
    }
    return (
        <box class="settings-row" spacing={8}>
            <switch
                valign={Gtk.Align.CENTER}
                tooltipText="Use this style"
                active={on}
                onNotifyActive={(self) => self.active !== on.peek() && setStyleOn(id, self.active)}
            />
            <button class="disclosure" hexpand onClicked={() => goTo(`css/${id}`)}>
                <box spacing={10}>
                    <label class="settings-title" label={styleName(id)} hexpand xalign={0} ellipsize={3} marginStart={8} />
                    <label class="hint" label="Needs files from the web" visible={missing((m) => !!m[id])} />
                    <label
                        class="error-text"
                        visible={problems((p) => !!p[id])}
                        label={problems((p) => `${p[id]?.length ?? 0} problem${p[id]?.length === 1 ? "" : "s"}`)}
                    />
                    <label class="row-value" label="Edit" />
                    <Icon name="chevron_right" size={20} class="dim" />
                </box>
            </button>
            {isOwn ? (
                <button
                    class="icon-button small"
                    tooltipText={list.get(() => (isShared(id) ? "Update the shared copy" : "Share: puts a copy into the shared styles"))}
                    valign={Gtk.Align.CENTER}
                    onClicked={share}
                >
                    <Icon name="share" size={18} />
                </button>
            ) : (
                <button class="icon-button small" tooltipText="Make it mine: copies it to your styles, where it may use everything" valign={Gtk.Align.CENTER} onClicked={take}>
                    <Icon name="person_add" size={18} />
                </button>
            )}
            <button class="icon-button small" tooltipText="Earlier" valign={Gtk.Align.CENTER} onClicked={() => moveStyle(id, -1)}>
                <Icon name="arrow_upward" size={18} />
            </button>
            <button class="icon-button small" tooltipText="Later" valign={Gtk.Align.CENTER} onClicked={() => moveStyle(id, 1)}>
                <Icon name="arrow_downward" size={18} />
            </button>
            <button class="icon-button small" tooltipText="Move to trash" valign={Gtk.Align.CENTER} onClicked={() => (removeStyle(id), tell(`“${styleName(id)}” is in the trash`))}>
                <Icon name="delete" size={18} />
            </button>
        </box>
    )
}

function StyleList({ kind }: { kind: StyleKind }) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL}>
            <For each={LISTS[kind].get((list) => list.map((s) => `${kind}/${s.file}`))}>{(id: string) => <StyleRow id={id as StyleId} />}</For>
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
    const find = () =>
        findFromSettings((code) => {
            const id = addStyle(code.replace(/^[#.]/, "").replace(/[#.>\s]+/g, " "))
            setChosen({ id, code })
            return `css/${id}`
        })
    return (
        <box>
            <Page
                title="Custom CSS"
                hint="Change the look of any part of the shell with your own rules"
                visible={selected((s) => s === null)}
            >
                <Section
                    title="Your styles"
                    hint="They stay on this PC and may use everything, also from the web. When two change the same thing, the lower one wins"
                >
                    <StyleList kind="own" />
                    <AddStyle />
                </Section>
                <Section
                    title="Shared styles"
                    hint="They come along when you share your setup, or came with one. They can't use any files or the web, and yours win over them"
                >
                    <StyleList kind="shared" />
                    <Block visible={css.styles.get((list) => !list.length)}>
                        <label class="hint" label="None yet. The share button of a style above puts a copy here." xalign={0} wrap />
                    </Block>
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
                        <box spacing={6} valign={Gtk.Align.CENTER}>
                            {(["own", "shared"] as StyleKind[]).map((kind) => (
                                <button
                                    class="pill-button"
                                    onClicked={() => {
                                        closePopup("settings")
                                        runTool("files", { path: STYLE_DIRS[kind] })
                                    }}
                                >
                                    <label label={kind === "own" ? "Yours" : "Shared"} />
                                </button>
                            ))}
                        </box>
                    </Row>
                    <Row title="Point at a part" hint="Shows the name and the CSS of what is under the mouse. A right click starts a style for it">
                        <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={find}>
                            <label label="Start" />
                        </button>
                    </Row>
                    <Row title="Inspector" hint="Everything that GTK knows, for experts. Slow while it is open">
                        <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={inspect}>
                            <label label="Open" />
                        </button>
                    </Row>
                </Section>
            </Page>
            <box visible={selected((s) => s !== null)} hexpand>
                <With value={selected}>{(id) => id && <Editor id={id} />}</With>
            </box>
        </box>
    )
}
