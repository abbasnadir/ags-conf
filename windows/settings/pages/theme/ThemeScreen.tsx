// Everything in one theme: its CSS, pictures and fonts. Colors and everything else that it decides is changed on the other pages,
// while the theme is in use.
import { Gtk } from "ags/gtk4"
import { createComputed, createState, With } from "gnim"
import { allowed } from "../../../../shared/lib/allowed"
import { pictureStyle, thumbnail } from "../../../../shared/lib/image"
import { activeTheme, AnyTheme, themeWithId } from "../../../../shared/services/look/active-theme"
import { StyleId, stylesOf } from "../../../../shared/services/look/custom-css"
import { familiesOf } from "../../../../shared/services/look/theme-fonts"
import { canEdit, FolderTheme, folderThemes, pictureStates, STYLE, themeChanges, themeFile, themePicture } from "../../../../shared/services/look/theme-folders"
import { pictureUse } from "../../../../shared/services/look/theme-files"
import { Flow } from "../../../../shared/ui/Flow"
import { Icon } from "../../../../shared/ui/Icon"
import { goBack, goOn } from "../../nav"
import { choosePicture } from "../../rows/ImageRow"
import { Block, LinkRow, Page, Row, Section } from "../../rows/layout"
import { ExamplesRow } from "../editor/Examples"
import { AddStyle, StyleRow } from "../editor/StyleRow"
import { addStyleTo, addThemeFont, addThemePicture, changeMainStyle, offerReset, offerThemeCopy, pickTheme, removeThemeFile, shareTheme } from "./own-themes"

const Button = ({ label, onClicked }: { label: string; onClicked: () => void }) => (
    <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={onClicked}>
        <label label={label} />
    </button>
)

function Picture({ theme, name }: { theme: FolderTheme; name: string }) {
    const title = name.replace("pictures/", "")
    const path = themePicture(theme, name)
    const use = pictureUse(theme, name)
    return (
        <overlay tooltipText={use || title}>
            <box orientation={Gtk.Orientation.VERTICAL} class="theme-file">
                <box class="theme-picture" css={path ? pictureStyle(thumbnail(path)) : ""} heightRequest={64} />
                <label class="theme-name" label={title} ellipsize={2} maxWidthChars={1} hexpand />
                <label class="theme-name dim" label={use ? "In use" : "Not in use"} />
            </box>
            <button
                $type="overlay"
                class="theme-button"
                halign={Gtk.Align.END}
                valign={Gtk.Align.START}
                visible={!use}
                tooltipText={`Delete ${title}`}
                onClicked={() => void removeThemeFile(theme, name)}
            >
                <Icon name="close" size={14} />
            </button>
        </overlay>
    )
}

function Font({ theme, name }: { theme: FolderTheme; name: string }) {
    const [families, setFamilies] = createState("")
    const path = themeFile(theme, name)
    if (path) void familiesOf(path).then((names) => names.length && setFamilies(`font-family: "${names[0]}"`))
    return (
        <Row title={name.replace("fonts/", "")} hint={families}>
            <button class="icon-button small" tooltipText="Move to trash" valign={Gtk.Align.CENTER} onClicked={() => void removeThemeFile(theme, name)}>
                <Icon name="delete" size={18} />
            </button>
        </Row>
    )
}

/** Its styles, the one that it is built on first. That is the one of the ready-made theme until you have your own version. */
function stylesIn({ ready, own, changes }: AnyTheme): { id: StyleId; isMain: boolean }[] {
    const folder = own ?? changes
    const yours = folder ? stylesOf(folder).map((id, i) => ({ id, isMain: folder.css[i] === STYLE })) : []
    return ready?.style && !yours.some((s) => s.isMain) ? [...stylesOf(ready.style).map((id) => ({ id, isMain: true })), ...yours] : yours
}

function Contents({ theme }: { theme: AnyTheme }) {
    const { id, ready, own, changes } = theme
    const folder = own ?? changes
    if (folder && !canEdit(folder)) {
        return (
            <box orientation={Gtk.Orientation.VERTICAL} spacing={18}>
                <Section>
                    <Row title="You have to allow this theme first" hint="The shell asks you when you use it. It also asks again after another program has changed the theme.">
                        <Button label="Use this theme" onClicked={() => pickTheme(id)} />
                    </Row>
                </Section>
                <Section title="Styles" visible={folder.css.length > 0}>
                    {stylesIn(theme).map((style) => (
                        <StyleRow {...style} canCopy={false} />
                    ))}
                </Section>
            </box>
        )
    }
    const addPicture = async () => {
        const path = await choosePicture()
        if (path) await addThemePicture(id, path)
    }
    const files = (kind: "pictures" | "fonts") => folder?.[kind] ?? []
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={18}>
            <Section>
                <Row title="Use this theme" hint="You only see changes in its CSS on the screen while you use it." visible={activeTheme((t) => t.id !== id)}>
                    <Button label="Use" onClicked={() => pickTheme(id)} />
                </Row>
                <Row title="Make a copy" hint={own ? undefined : "The copy is one of your own themes, so you can share it."}>
                    <Button label="Copy…" onClicked={() => offerThemeCopy(theme)} />
                </Row>
                {!!own && (
                    <Row title="Share this theme">
                        <Button label="Share…" onClicked={() => shareTheme(own)} />
                    </Row>
                )}
                {!!changes && (
                    <Row title="You have changed this theme">
                        <Button label="Reset to original…" onClicked={() => offerReset(theme)} />
                    </Row>
                )}
            </Section>
            <Section title="Styles" hint="The shell uses the main style first, then what you change in Customize, and then the other styles from top to bottom.">
                {stylesIn(theme).map((style) => (
                    <StyleRow {...style} />
                ))}
                <Row
                    title="Add a main style"
                    hint="What you choose in Customize wins over the main style, but not over the other styles."
                    visible={!stylesIn(theme).some((s) => s.isMain)}
                >
                    <Button label="Add" onClicked={() => void changeMainStyle(id)} />
                </Row>
                <AddStyle example="Round clock" onAdd={(name) => addStyleTo(id, name)} />
                <ExamplesRow />
            </Section>
            <Section
                title="Picture files"
                hint={ready ? "What its CSS can use, together with the pictures that come with the theme." : "What its CSS can use."}
            >
                <LinkRow
                    title="Change or delete pictures on the screen"
                    icon="image"
                    visible={activeTheme((t) => t.id === id)}
                    onClicked={() => goOn("theme/pictures")}
                />
                <Block visible={files("pictures").length > 0}>
                    <Flow items={createComputed(() => files("pictures"))} minPerLine={6} perLine={6} spacing={10}>
                        {(name) => <Picture theme={folder!} name={name} />}
                    </Flow>
                </Block>
                <Row title="Add a file">
                    <Button label="Choose a file…" onClicked={() => void addPicture()} />
                </Row>
            </Section>
            <Section title="Fonts" hint="Others don't need to install these fonts.">
                {files("fonts").map((name) => (
                    <Font theme={folder!} name={name} />
                ))}
                <Row title="Add a font">
                    <Button label="Choose a file…" onClicked={() => void addThemeFont(id)} />
                </Row>
            </Section>
        </box>
    )
}

/** `id` is what theme.selected says for the theme. */
export function ThemeScreen({ id }: { id: string }) {
    /** Not built again while somebody types in one of its styles */
    const content = createComputed(() => {
        allowed()
        folderThemes()
        themeChanges()
        const theme = themeWithId(id)
        const folder = theme.own ?? theme.changes
        return JSON.stringify([theme.id, folder && { ...folder, look: 0, versions: 0, original: 0, state: pictureStates(folder), uses: folder.pictures.map((name) => pictureUse(folder, name)), editable: canEdit(folder) }])
    })
    return (
        <Page title={id.replace(/^themes\//, "")} onBack={goBack}>
            <box>
                <With value={content}>
                    {() => {
                        const theme = themeWithId(id)
                        return theme.id === id ? <Contents theme={theme} /> : <label class="dim" label="This theme doesn't exist anymore" hexpand />
                    }}
                </With>
            </box>
        </Page>
    )
}
