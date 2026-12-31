// Ready-made themes and your own.
import { Gtk } from "ags/gtk4"
import { createComputed, createState, With } from "gnim"
import { allowed } from "../../../../shared/lib/allowed"
import { ColorOverrides } from "../../../../shared/lib/color"
import { pictureStyle, thumbnail } from "../../../../shared/lib/image"
import { READY_THEMES, readyLook, ReadyTheme } from "../../../../shared/services/look/ready-themes"
import { applyLook, folderLook, FROM_WALLPAPER, selectedName, themeInUse } from "../../../../shared/services/look/saved-themes"
import { hasOwnStyles } from "../../../../shared/services/look/custom-css"
import { itemCommands } from "../../../../shared/services/look/theme-files"
import { FolderTheme, folderThemes, isAllowed, pictureStates, refreshThemes } from "../../../../shared/services/look/theme-folders"
import { popupOpen } from "../../../../shared/services/popups"
import { savedCommands } from "../../../../shared/settings/commands"
import { settings } from "../../../../shared/settings/options"
import { Look } from "../../../../shared/settings/types"
import { Flow } from "../../../../shared/ui/Flow"
import { Icon } from "../../../../shared/ui/Icon"
import { SwitchRow } from "../../rows/controls"
import { Block, Row, Section } from "../../rows/layout"
import { goOn } from "../../nav"
import { addTheme, makeCopy, removeTheme, saveCurrent, shareTheme, useReadyTheme, useTheme } from "./own-themes"

export const { theme } = settings

// ---------------------------------------------------------------- ready-made themes

interface Theme {
    name: string
    look: Look
    ready?: ReadyTheme
    own?: FolderTheme
    /** Instead of using it, and without buttons */
    onOpen?: () => void
}

const COLORS = "theme.overrides"
const WALLPAPER = "wallpaper.current"

const WALLPAPER_COLORS: Look = { "theme.source": "wallpaper", "theme.style": "", [COLORS]: {} }

const CardButton = ({ icon, tip, onClicked }: { icon: string; tip: string; onClicked: () => void }) => (
    <button class="theme-button" tooltipText={tip} onClicked={onClicked}>
        <Icon name={icon} size={14} />
    </button>
)

function ThemeCard({ name, look, ready, own, onOpen }: Theme) {
    const c = (look[COLORS] ?? {}) as ColorOverrides
    const id = own ? selectedName(own) : name
    const apply = () => {
        if (onOpen) onOpen()
        else if (own) useTheme(own)
        else if (ready) useReadyTheme(ready)
        else applyLook(name, look, id)
    }
    const image = (path: string) => (path ? pictureStyle(thumbnail(path)) : "")
    const picture = look[WALLPAPER]
        ? image(look[WALLPAPER] as string)
        : look["theme.source"] === "wallpaper"
          ? settings.wallpaper.current.get(image)
          : ""
    const colors = [c.surface, c.primary, c.secondary, c.tertiary].filter(Boolean)
    return (
        <overlay>
            <button class={themeInUse((t) => `theme-card ${t === id ? "active" : ""}`)} onClicked={apply}>
                <box orientation={Gtk.Orientation.VERTICAL}>
                    <box
                        class="theme-picture"
                        css={picture || `background-color: ${c.surface ?? look["theme.seed"] ?? "#444444"};`}
                        heightRequest={84}
                    >
                        <box class="theme-dots" spacing={3} valign={Gtk.Align.END} halign={Gtk.Align.START} visible={colors.length > 0}>
                            {colors.map((d) => (
                                <box class="theme-dot" css={`background-color: ${d};`} />
                            ))}
                        </box>
                    </box>
                    <label class="theme-name" label={name} ellipsize={3} />
                </box>
            </button>
            {/* Not inside of the card: a button takes every click in it for itself. */}
            {(own || ready) && !onOpen && (
                <box $type="overlay" halign={Gtk.Align.END} valign={Gtk.Align.START}>
                    {ready && <CardButton icon="edit" tip={`Make your own version of ${name}`} onClicked={() => void edit(ready)} />}
                    {own && <CardButton icon="edit" tip={`Edit ${name}`} onClicked={() => goOn(`editor/${id}`)} />}
                    {own && <CardButton icon="share" tip={`Share ${name}`} onClicked={() => shareTheme(own)} />}
                    {own && <CardButton icon="close" tip={`Delete ${name}`} onClicked={() => void removeTheme(own)} />}
                </box>
            )}
        </overlay>
    )
}

async function edit(ready: ReadyTheme) {
    const copy = await makeCopy(ready)
    if (copy) goOn(`editor/${selectedName(copy)}`)
}

/** With their pictures only after you allowed them. Cards stay as they are while somebody types in the CSS of a theme. */
const ownThemes = createComputed(() => {
    allowed()
    return folderThemes().map((t) => JSON.stringify({ theme: { ...t, state: pictureStates(t) }, useFiles: isAllowed(t) }))
})

/** Your themes. A click uses them, unless there is an `onOpen`. */
export function OwnThemes({ onOpen }: { onOpen?: (theme: FolderTheme) => void }) {
    return (
        <Flow items={ownThemes} minPerLine={4} perLine={4} spacing={10}>
            {(item) => {
                const { theme, useFiles } = JSON.parse(item) as { theme: FolderTheme; useFiles: boolean }
                return <ThemeCard name={theme.name} look={folderLook(theme, useFiles)} own={theme} onOpen={onOpen && (() => onOpen(theme))} />
            }}
        </Flow>
    )
}

export function ReadyThemes() {
    return (
        <Section title="Ready-made themes" hint="You can use every theme in dark or light. Choose the mode below.">
            <Block>
                <With value={theme.mode.get}>
                    {(mode) => (
                        <Gtk.FlowBox selectionMode={Gtk.SelectionMode.NONE} minChildrenPerLine={4} maxChildrenPerLine={4} homogeneous hexpand columnSpacing={10} rowSpacing={10}>
                            <ThemeCard name={FROM_WALLPAPER} look={WALLPAPER_COLORS} />
                            {READY_THEMES.map((t) => (
                                <ThemeCard name={t.name} look={readyLook(t, t[mode])} ready={t} />
                            ))}
                        </Gtk.FlowBox>
                    )}
                </With>
            </Block>
            <SwitchRow title="Change the wallpaper too" option={theme.withWallpaper} />
        </Section>
    )
}

export function YourThemes() {
    let entry: Gtk.Entry
    const save = () => {
        const name = entry.text.trim()
        if (!name) return entry.grab_focus()
        entry.text = ""
        void saveCurrent(name, withCommands.peek(), withYours.peek())
    }
    const [withCommands, setWithCommands] = createState(false)
    const [withYours, setWithYours] = createState(false)
    popupOpen("settings").subscribe(() => popupOpen("settings").peek() && refreshThemes())
    return (
        <Section title="Your themes">
            <Block visible={folderThemes((all) => all.length > 0)}>
                <OwnThemes />
            </Block>
            <Row title="Add a theme" hint="The shell asks you before it uses pictures, styles, fonts or commands from somebody else.">
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => void addTheme()}>
                    <label label="Choose a file…" />
                </button>
            </Row>
            <Row title="Save the current look" hint="The new theme gets the colors, bars and lock screen, and copies of the pictures, fonts and CSS of the theme that you use now.">
                <entry widthChars={20} valign={Gtk.Align.CENTER} placeholderText="Name" $={(self) => (entry = self)} onActivate={save} />
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={save}>
                    <label label="Save" />
                </button>
            </Row>
            <Row
                title="Save your CSS for all themes too"
                hint="You see it with every theme anyway, but others only get it if it is in your theme."
                visible={hasOwnStyles}
            >
                <switch valign={Gtk.Align.CENTER} onNotifyActive={(self) => setWithYours(self.active)} />
            </Row>
            <Row
                title="Save the commands of bar items too"
                hint="Everybody who gets your theme can read them."
                visible={savedCommands.get(() => Object.keys(itemCommands()).length > 0)}
            >
                <switch valign={Gtk.Align.CENTER} onNotifyActive={(self) => setWithCommands(self.active)} />
            </Row>
        </Section>
    )
}
