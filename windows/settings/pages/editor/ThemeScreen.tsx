// Everything in one of your themes: its look, CSS, pictures and fonts.
import { Gtk } from "ags/gtk4"
import { createComputed, createState, With } from "gnim"
import { allowed } from "../../../../shared/lib/allowed"
import { pictureStyle, thumbnail } from "../../../../shared/lib/image"
import { addThemeStyle, stylesOf } from "../../../../shared/services/look/custom-css"
import { selectedName, themeInUse } from "../../../../shared/services/look/saved-themes"
import { familiesOf } from "../../../../shared/services/look/theme-fonts"
import { canEdit, FolderTheme, folderThemes, pictureStates, STYLE, themeFile, themePicture } from "../../../../shared/services/look/theme-folders"
import { Flow } from "../../../../shared/ui/Flow"
import { Icon } from "../../../../shared/ui/Icon"
import { goBack } from "../../nav"
import { choosePicture } from "../../rows/ImageRow"
import { Block, Page, Row, Section } from "../../rows/layout"
import { addThemeFont, addThemePicture, offerUpdate, removeThemeFile, shareTheme, useTheme } from "../theme/own-themes"
import { ExamplesRow } from "./Examples"
import { AddStyle, StyleRow } from "./StyleRow"

const Button = ({ label, onClicked }: { label: string; onClicked: () => void }) => (
    <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={onClicked}>
        <label label={label} />
    </button>
)

function Picture({ theme, name }: { theme: FolderTheme; name: string }) {
    const title = name.replace("pictures/", "")
    const path = themePicture(theme, name)
    return (
        <overlay tooltipText={title}>
            <box orientation={Gtk.Orientation.VERTICAL} class="theme-file">
                <box class="theme-picture" css={path ? pictureStyle(thumbnail(path)) : ""} heightRequest={64} />
                <label class="theme-name" label={title} ellipsize={2} maxWidthChars={1} hexpand />
            </box>
            <button
                $type="overlay"
                class="theme-button"
                halign={Gtk.Align.END}
                valign={Gtk.Align.START}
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

function Contents({ theme, editable }: { theme: FolderTheme; editable: boolean }) {
    const addPicture = async () => {
        const path = await choosePicture()
        if (path) await addThemePicture(theme, path)
    }
    if (!editable) {
        return (
            <box orientation={Gtk.Orientation.VERTICAL} spacing={18}>
                <Section>
                    <Row title="You have to allow this theme first" hint="The shell asks you when you use it. It also asks again after another program has changed the theme.">
                        <Button label="Use this theme" onClicked={() => useTheme(theme)} />
                    </Row>
                </Section>
                <Section title="Styles" visible={theme.css.length > 0}>
                    {stylesOf(theme).map((id, i) => (
                        <StyleRow id={id} isMain={theme.css[i] === STYLE} canCopy={false} />
                    ))}
                </Section>
            </box>
        )
    }
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={18}>
            <Section>
                <Row
                    title="Use this theme"
                    hint="You only see changes in its CSS on the screen while you use it."
                    visible={themeInUse((t) => t !== selectedName(theme))}
                >
                    <Button label="Use" onClicked={() => useTheme(theme)} />
                </Row>
                <Row title="Update with the current look" hint="Change colors, bars and wallpaper in Customize, and put them into this theme here.">
                    <Button label="Update…" onClicked={() => offerUpdate(theme)} />
                </Row>
                <Row title="Share this theme">
                    <Button label="Share…" onClicked={() => shareTheme(theme)} />
                </Row>
            </Section>
            <Section title="Styles" hint="The shell uses the main style first, then what you change in Customize, and then the other styles from top to bottom.">
                {stylesOf(theme).map((id, i) => (
                    <StyleRow id={id} isMain={theme.css[i] === STYLE} />
                ))}
                <AddStyle example="Round clock" onAdd={(name) => addThemeStyle(theme, name)} />
                <ExamplesRow />
            </Section>
            <Section title="Pictures" hint="The CSS of a theme can only use these pictures.">
                <Block visible={theme.pictures.length > 0}>
                    <Flow items={createComputed(() => theme.pictures)} minPerLine={6} perLine={6} spacing={10}>
                        {(name) => <Picture theme={theme} name={name} />}
                    </Flow>
                </Block>
                <Row title="Add a picture">
                    <Button label="Choose a file…" onClicked={() => void addPicture()} />
                </Row>
            </Section>
            <Section title="Fonts" hint="Others don't need to install these fonts.">
                {theme.fonts.map((name) => (
                    <Font theme={theme} name={name} />
                ))}
                <Row title="Add a font">
                    <Button label="Choose a file…" onClicked={() => void addThemeFont(theme)} />
                </Row>
            </Section>
        </box>
    )
}

/** `place` is what theme.selected says for the theme. */
export function ThemeScreen({ place }: { place: string }) {
    const find = (all: FolderTheme[]) => all.find((t) => selectedName(t) === place)
    /** Not built again while somebody types in one of its styles */
    const content = createComputed(() => {
        allowed()
        const theme = find(folderThemes())
        return JSON.stringify(theme ? { ...theme, look: 0, versions: 0, state: pictureStates(theme), editable: canEdit(theme) } : null)
    })
    return (
        <Page title={place.replace(/^themes\//, "")} onBack={goBack}>
            <box>
                <With value={content}>
                    {(text) => {
                        const theme = find(folderThemes.peek())
                        const about = JSON.parse(text) as { editable: boolean } | null
                        return theme && about ? <Contents theme={theme} editable={about.editable} /> : <label class="dim" label="This theme doesn't exist anymore" hexpand />
                    }}
                </With>
            </box>
        </Page>
    )
}
