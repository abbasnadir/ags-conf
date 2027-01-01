// Your CSS for all themes, and what helps with writing any CSS. Both are parts of Customize > Themes.
import { Gtk } from "ags/gtk4"
import { For } from "gnim"
import { THEME_FOLDER } from "../../../../shared/lib/pictures"
import { sharedPath } from "../../../../shared/lib/shared-folder"
import { runTool } from "../../../../shared/lib/tools"
import { timeout } from "../../../../shared/lib/util"
import { addStyle, STYLE_DIR, StyleId } from "../../../../shared/services/look/custom-css"
import { closePopup } from "../../../../shared/services/popups"
import { goBack, goTo } from "../../nav"
import { SwitchRow } from "../../rows/controls"
import { LinkRow, Page, Row, Section } from "../../rows/layout"
import { ExamplesRow } from "../editor/Examples"
import { findFromSettings } from "../editor/Finder"
import { css, setChosen } from "../editor/state"
import { UnusedFiles } from "../editor/StyleEditor"
import { AddStyle, StyleRow } from "../editor/StyleRow"

function FolderButton({ label, path }: { label: string; path: () => string | null }) {
    const show = () => {
        const folder = path()
        if (!folder) return
        closePopup("settings")
        runTool("files", { path: folder })
    }
    return (
        <button class="pill-button" onClicked={show}>
            <label label={label} />
        </button>
    )
}

export function Tools() {
    const inspect = () => {
        closePopup("settings")
        timeout(300, () => Gtk.Window.set_interactive_debugging(true))
    }
    const find = () =>
        findFromSettings((code) => {
            const id = addStyle(code.replace(/^[#.]/, "").replace(/[#.>\s]+/g, " "))
            setChosen({ id, code })
            return `theme/${id}`
        })
    return (
        <Section folded title="Tools for CSS">
            <Row title="Inspect CSS" hint="You can move the mouse over any part of the shell to see its name and CSS. Right-click a part to write CSS for it.">
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={find}>
                    <label label="Start" />
                </button>
            </Row>
            <Row title="GTK Inspector">
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={inspect}>
                    <label label="Open" />
                </button>
            </Row>
            <Row title="Open the folders">
                <box spacing={6} valign={Gtk.Align.CENTER}>
                    <FolderButton label="Your themes" path={() => sharedPath(THEME_FOLDER)} />
                    <FolderButton label="CSS for all themes" path={() => STYLE_DIR} />
                </box>
            </Row>
            <SwitchRow
                title="Use custom CSS"
                hint="This is for the CSS of your own themes and for all themes. If CSS hides this window, you can turn it off in a terminal: ags request css off"
                option={css.enabled}
            />
        </Section>
    )
}

export function AllStyles() {
    return (
        <Page
            title="CSS for all themes"
            hint="These styles stay on whichever theme you use, and only you have them. You can use files and the web in them."
            onBack={goBack}
        >
            <Section title="Styles" hint="If two styles change the same thing, the shell uses the lower one.">
                <box orientation={Gtk.Orientation.VERTICAL}>
                    <For each={css.own.get((list) => list.map((s) => `own/${s.file}`))}>{(id: string) => <StyleRow id={id as StyleId} />}</For>
                </box>
                <AddStyle example="My clock" onAdd={addStyle} />
                <UnusedFiles />
            </Section>
            <Section>
                <ExamplesRow />
            </Section>
        </Page>
    )
}

export function StylesRow() {
    const count = css.own.get((list) => list.filter((s) => s.on).length)
    return (
        <LinkRow
            title="CSS for all themes"
            hint={count((n) => (n ? `${n} ${n === 1 ? "style is" : "styles are"} on` : "No style is on"))}
            icon="css"
            onClicked={() => goTo("theme/all")}
        />
    )
}
