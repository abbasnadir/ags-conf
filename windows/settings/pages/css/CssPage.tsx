// Customize > Custom CSS.
import { Gtk } from "ags/gtk4"
import { For, With } from "gnim"
import { THEME_FOLDER } from "../../../../shared/lib/pictures"
import { sharedPath } from "../../../../shared/lib/shared-folder"
import { runTool } from "../../../../shared/lib/tools"
import { timeout } from "../../../../shared/lib/util"
import { addStyle, STYLE_DIR, StyleId } from "../../../../shared/services/look/custom-css"
import { closePopup } from "../../../../shared/services/popups"
import { SwitchRow } from "../../rows/controls"
import { Page, Row, Section } from "../../rows/layout"
import { Editor, UnusedFiles } from "./Editor"
import { Examples } from "./Examples"
import { findFromSettings } from "./Finder"
import { css, selected, setChosen } from "./state"
import { AddStyle, StyleRow } from "./StyleRow"
import { ThemeStyles } from "./ThemeStyles"

function FolderButton({ label, path }: { label: string; path: () => string | null }) {
    const open = () => {
        const folder = path()
        if (!folder) return
        closePopup("settings")
        runTool("files", { path: folder })
    }
    return (
        <button class="pill-button" onClicked={open}>
            <label label={label} />
        </button>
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
            <Page title="Custom CSS" visible={selected((s) => s === null)}>
                <Section
                    title="For all themes"
                    hint="These styles stay on whichever theme you use, and only you have them. You can use files and the web in them. If two styles change the same thing, the shell uses the lower one."
                >
                    <box orientation={Gtk.Orientation.VERTICAL}>
                        <For each={css.own.get((list) => list.map((s) => `own/${s.file}`))}>{(id: string) => <StyleRow id={id as StyleId} />}</For>
                    </box>
                    <AddStyle example="My clock" onAdd={addStyle} />
                    <UnusedFiles />
                </Section>
                <ThemeStyles />
                <Section title="Examples" hint="You can click an example to add it to your styles for all themes.">
                    <Examples />
                </Section>
                <Section title="Tools">
                    <SwitchRow
                        title="Use custom CSS"
                        hint="This is for your styles and those of your own themes. If a style hides this window, you can turn them off in a terminal: ags request css off"
                        option={css.enabled}
                    />
                    <Row title="Open the folders">
                        <box spacing={6} valign={Gtk.Align.CENTER}>
                            <FolderButton label="All themes" path={() => STYLE_DIR} />
                            <FolderButton label="Your themes" path={() => sharedPath(THEME_FOLDER)} />
                        </box>
                    </Row>
                    <Row title="Inspect CSS" hint="You can move the mouse over any part of the shell to see its name and CSS. Right-click a part to write a style for it.">
                        <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={find}>
                            <label label="Start" />
                        </button>
                    </Row>
                    <Row title="GTK Inspector">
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
