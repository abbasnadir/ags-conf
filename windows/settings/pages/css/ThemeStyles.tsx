// The theme editor: choose a theme, and see or change the CSS that belongs to it.
import { Gtk } from "ags/gtk4"
import { createComputed, createState, With } from "gnim"
import { allowed } from "../../../../shared/lib/allowed"
import { THEME_FOLDER } from "../../../../shared/lib/pictures"
import { addThemeStyle, stylesOf } from "../../../../shared/services/look/custom-css"
import { READY_THEMES, ReadyTheme } from "../../../../shared/services/look/ready-themes"
import { selectedName, themeInUse } from "../../../../shared/services/look/saved-themes"
import { canEdit, FolderTheme, folderThemes, STYLE } from "../../../../shared/services/look/theme-folders"
import { Flow } from "../../../../shared/ui/Flow"
import { goOn } from "../../nav"
import { Block, Row, Section } from "../../rows/layout"
import { makeCopy, useReadyTheme, useTheme } from "../theme/own-themes"
import { AddStyle, StyleRow } from "./StyleRow"

const [picked, setPicked] = createState("")

/** Names as in theme.selected */
const names = createComputed(() => [...folderThemes().map(selectedName), ...READY_THEMES.map((t) => t.name)])
/** The one that you chose here, or else the one in use. "" when that has no name. */
const shown = createComputed(() => [picked(), themeInUse()].find((name) => names().includes(name)) ?? "")

/** Opens this part for a theme. */
export function showStyles(name: string) {
    setPicked(name)
    goOn("css")
}

const Button = ({ label, onClicked }: { label: string; onClicked: () => void }) => (
    <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={onClicked}>
        <label label={label} />
    </button>
)

function UseRow({ name, onUse }: { name: string; onUse: () => void }) {
    return (
        <Row title="You use another theme now" hint="Use this theme to see its CSS on the screen." visible={themeInUse((t) => t !== name)}>
            <Button label="Use this theme" onClicked={onUse} />
        </Row>
    )
}

function Ready({ theme }: { theme: ReadyTheme }) {
    const copy = async () => {
        const made = await makeCopy(theme)
        if (made) setPicked(selectedName(made))
    }
    return (
        <box orientation={Gtk.Orientation.VERTICAL}>
            {theme.style !== "" && <UseRow name={theme.name} onUse={() => useReadyTheme(theme)} />}
            {stylesOf(theme.style).map((id) => (
                <StyleRow id={id} isMain />
            ))}
            <Row
                title={theme.style ? "This theme comes with the shell" : "This theme only has colors"}
                hint={theme.style ? "You can look at its CSS. To change it, make your own copy of the theme." : "To add CSS to it, make your own copy of the theme."}
            >
                <Button label="Make a copy" onClicked={() => void copy()} />
            </Row>
        </box>
    )
}

function Own({ theme, editable }: { theme: FolderTheme; editable: boolean }) {
    return (
        <box orientation={Gtk.Orientation.VERTICAL}>
            {editable && <UseRow name={selectedName(theme)} onUse={() => useTheme(theme)} />}
            {stylesOf(theme).map((id, i) => (
                <StyleRow id={id} isMain={theme.css[i] === STYLE} canCopy={editable} />
            ))}
            {editable ? (
                <AddStyle example="Round clock" onAdd={(name) => addThemeStyle(theme, name)} />
            ) : (
                <Row title="You have to allow this theme first" hint="The shell asks you when you use it. It also asks again after another program has changed the theme.">
                    <Button label="Use this theme" onClicked={() => useTheme(theme)} />
                </Row>
            )}
        </box>
    )
}

/** Only built again when something in it is different. */
const content = createComputed(() => {
    allowed()
    const name = shown()
    const own = folderThemes().find((t) => selectedName(t) === name)
    return JSON.stringify(own ? { name, css: own.css, editable: canEdit(own) } : { name })
})

export function ThemeStyles() {
    return (
        <Section
            title="For one theme"
            hint="You only see these styles while you use their theme. What you change in Customize wins over the main style, and other styles win over both."
        >
            <Block>
                <Flow items={names} perLine={8}>
                    {(name) => (
                        <button class={shown((s) => `chip ${s === name ? "active" : ""}`)} onClicked={() => setPicked(name)}>
                            <label label={name.replace(`${THEME_FOLDER}/`, "")} />
                        </button>
                    )}
                </Flow>
            </Block>
            <box>
                <With value={content}>
                    {(text) => {
                        const { name, editable } = JSON.parse(text) as { name: string; editable?: boolean }
                        const own = folderThemes.peek().find((t) => selectedName(t) === name)
                        const ready = READY_THEMES.find((t) => t.name === name)
                        if (own) return <Own theme={own} editable={!!editable} />
                        return ready ? <Ready theme={ready} /> : <Row title="Choose a theme to see its CSS" />
                    }}
                </With>
            </box>
        </Section>
    )
}
