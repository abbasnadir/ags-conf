// Customize > Theme editor: your themes, and what is in them. Choosing a theme is on the Personalization page.
import { Gtk } from "ags/gtk4"
import { For, With } from "gnim"
import { THEME_FOLDER } from "../../../../shared/lib/pictures"
import { sharedPath } from "../../../../shared/lib/shared-folder"
import { runTool } from "../../../../shared/lib/tools"
import { timeout } from "../../../../shared/lib/util"
import { addStyle, STYLE_DIR, StyleId } from "../../../../shared/services/look/custom-css"
import { READY_THEMES } from "../../../../shared/services/look/ready-themes"
import { selectedName } from "../../../../shared/services/look/saved-themes"
import { FolderTheme, folderThemes } from "../../../../shared/services/look/theme-folders"
import { closePopup } from "../../../../shared/services/popups"
import { goBack, goOn } from "../../nav"
import { offer } from "../../Offer"
import { SwitchRow } from "../../rows/controls"
import { Block, LinkRow, Page, Row, Section } from "../../rows/layout"
import { makeCopy, saveCurrent } from "../theme/own-themes"
import { OwnThemes } from "../theme/Themes"
import { ExamplesRow, ExamplesScreen } from "./Examples"
import { findFromSettings } from "./Finder"
import { css, isStyle, selected, setChosen } from "./state"
import { StyleEditor, UnusedFiles } from "./StyleEditor"
import { AddStyle, StyleRow } from "./StyleRow"
import { ThemeScreen } from "./ThemeScreen"

const open = (theme: FolderTheme | null) => theme && goOn(`editor/${selectedName(theme)}`)

function NewTheme() {
    let entry: Gtk.Entry
    const taken = () => {
        const name = entry.text.trim()
        entry.text = ""
        return name
    }
    const fromLook = async () => {
        if (!entry.text.trim()) return entry.grab_focus()
        open(await saveCurrent(taken(), false, false))
    }
    const fromReady = () =>
        offer(
            "Make your own version of",
            READY_THEMES.map((theme) => ({
                icon: "palette",
                title: theme.name,
                hint: theme.style ? "Colors, pictures and CSS" : "Colors and wallpapers",
                onChoose: async () => open(await makeCopy(theme, taken())),
            })),
        )
    return (
        <Block title="New theme">
            <box spacing={6}>
                <entry hexpand placeholderText="Name" $={(self) => (entry = self)} onActivate={() => void fromLook()} />
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => void fromLook()}>
                    <label label="From the current look" />
                </button>
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={fromReady}>
                    <label label="From a ready-made theme…" />
                </button>
            </box>
        </Block>
    )
}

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

function Tools() {
    const inspect = () => {
        closePopup("settings")
        timeout(300, () => Gtk.Window.set_interactive_debugging(true))
    }
    const find = () =>
        findFromSettings((code) => {
            const id = addStyle(code.replace(/^[#.]/, "").replace(/[#.>\s]+/g, " "))
            setChosen({ id, code })
            return `editor/${id}`
        })
    return (
        <Section title="Tools">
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

function AllThemes() {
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

export const editorScreens = ["all", "examples"]
export const EditorScreen = ({ id }: { id: string }) => (id === "all" ? <AllThemes /> : <ExamplesScreen />)

export default function EditorPage() {
    const count = css.own.get((list) => list.filter((s) => s.on).length)
    return (
        <box>
            <Page title="Theme editor" visible={selected((s) => s === null)}>
                <Section title="Your themes" hint="You can click a theme to change what is in it.">
                    <Block visible={folderThemes((all) => all.length > 0)}>
                        <OwnThemes onOpen={open} />
                    </Block>
                    <NewTheme />
                </Section>
                <Section>
                    <LinkRow
                        title="CSS for all themes"
                        hint={count((n) => (n ? `${n} ${n === 1 ? "style is" : "styles are"} on, whichever theme you use` : "Stays on whichever theme you use"))}
                        icon="css"
                        onClicked={() => goOn("editor/all")}
                    />
                </Section>
                <Tools />
            </Page>
            <box visible={selected((s) => s !== null)} hexpand>
                <With value={selected}>
                    {(place) => {
                        if (!place || editorScreens.includes(place)) return <box />
                        return isStyle(place) ? <StyleEditor id={place} /> : <ThemeScreen place={place} />
                    }}
                </With>
            </box>
        </box>
    )
}
