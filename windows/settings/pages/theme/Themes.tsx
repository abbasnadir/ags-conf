// Ready-made themes and your own.
import { Gtk } from "ags/gtk4"
import { createComputed, createState, For } from "gnim"
import { allowed } from "../../../../shared/lib/allowed"
import { ColorOverrides } from "../../../../shared/lib/color"
import { pictureStyle, thumbnail } from "../../../../shared/lib/image"
import { activeTheme, COLORS, FROM_WALLPAPER, Mode, themeLook, themeWithId, WALLPAPER } from "../../../../shared/services/look/active-theme"
import { READY_THEMES } from "../../../../shared/services/look/ready-themes"
import { hasOwnStyles } from "../../../../shared/services/look/custom-css"
import { itemCommands, newerReady } from "../../../../shared/services/look/theme-files"
import { folderThemes, pictureStates, refreshThemes, themeChanges, themeIn } from "../../../../shared/services/look/theme-folders"
import { setMode } from "../../../../shared/services/look/theme"
import { popupOpen } from "../../../../shared/services/popups"
import { savedCommands } from "../../../../shared/settings/commands"
import { settings } from "../../../../shared/settings/options"
import { Look } from "../../../../shared/settings/types"
import { Flow } from "../../../../shared/ui/Flow"
import { Icon } from "../../../../shared/ui/Icon"
import { Segmented } from "../../../../shared/ui/Segmented"
import { Block, Row, Section } from "../../rows/layout"
import { addTheme, editTheme, pickTheme, removeTheme, saveCurrent, shareTheme, updateCopy } from "./own-themes"

export const { theme } = settings

const CardButton = ({ icon, tip, onClicked }: { icon: string; tip: string; onClicked: () => void }) => (
    <button class="theme-button" tooltipText={tip} onClicked={onClicked}>
        <Icon name={icon} size={14} />
    </button>
)

function ThemeCard({ id, mode }: { id: string; mode: Mode }) {
    const shown = themeWithId(id)
    const { name, own } = shown
    const look: Look = themeLook(shown, mode)
    const c = (look[COLORS] ?? {}) as ColorOverrides
    const image = (path: string) => (path ? pictureStyle(thumbnail(path)) : "")
    const picture = look[WALLPAPER]
        ? image(look[WALLPAPER] as string)
        : look["theme.source"] === "wallpaper"
          ? settings.wallpaper.current.get(image)
          : ""
    const colors = [c.surface, c.primary, c.secondary, c.tertiary].filter(Boolean)
    return (
        <overlay>
            <button class={activeTheme((t) => `theme-card ${t.id === id ? "active" : ""}`)} onClicked={() => pickTheme(id)}>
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
            <box $type="overlay" halign={Gtk.Align.END} valign={Gtk.Align.START}>
                <CardButton icon="edit" tip={`Edit ${name}`} onClicked={() => editTheme(id)} />
                {own && <CardButton icon="share" tip={`Share ${name}`} onClicked={() => shareTheme(own)} />}
                {own && <CardButton icon="close" tip={`Delete ${name}`} onClicked={() => void removeTheme(own)} />}
            </box>
        </overlay>
    )
}

/** What is on the cards. They stay as they are while somebody types in the CSS of a theme. */
const cardsOf = (ids: () => string[]) =>
    createComputed(() => {
        allowed()
        const mode = theme.mode()
        return ids().map((id) => {
            const { own, changes } = themeWithId(id)
            const folder = own ?? changes
            return JSON.stringify({ id, mode, look: folder?.look, versions: folder?.versions, pictures: folder && pictureStates(folder) })
        })
    })
const readyCards = cardsOf(() => (themeChanges(), [FROM_WALLPAPER, ...READY_THEMES.map((t) => t.name)]))
const ownCards = cardsOf(() => folderThemes().map((t) => t.place))

const Cards = ({ cards }: { cards: typeof ownCards }) => (
    <Flow items={cards} minPerLine={4} perLine={4} spacing={10}>
        {(card) => {
            const { id, mode } = JSON.parse(card) as { id: string; mode: Mode }
            return <ThemeCard id={id} mode={mode} />
        }}
    </Flow>
)

export function ReadyThemes() {
    return (
        <Section title="Ready-made themes">
            <Block>
                <Cards cards={readyCards} />
            </Block>
            <Row title="Mode">
                <box class="compact-choice" valign={Gtk.Align.CENTER}>
                    <Segmented
                        options={[
                            { id: "dark", label: "Dark", icon: "dark_mode" },
                            { id: "light", label: "Light", icon: "light_mode" },
                        ]}
                        value={theme.mode.get}
                        onSelect={setMode}
                    />
                </box>
            </Row>
        </Section>
    )
}

/** Your themes that were made of a ready-made one that is newer now */
const outdated = folderThemes((all) => all.filter((t) => newerReady(t)).map((t) => t.place))

function UpdateRow({ place }: { place: string }) {
    const theme = themeIn(place)
    const ready = theme && newerReady(theme)
    return (
        <Row title={`“${theme?.name}” can be updated`} hint={`“${ready?.name}” has changed since you copied it. What you changed yourself stays.`}>
            <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => theme && void updateCopy(theme)}>
                <label label="Update" />
            </button>
        </Row>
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
                <Cards cards={ownCards} />
            </Block>
            <box orientation={Gtk.Orientation.VERTICAL} visible={outdated((all) => all.length > 0)}>
                <For each={outdated}>{(place: string) => <UpdateRow place={place} />}</For>
            </box>
            <Row title="Add a theme" hint="The shell asks you before it uses pictures, styles, fonts or commands from somebody else.">
                <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={() => void addTheme()}>
                    <label label="Choose a file…" />
                </button>
            </Row>
            <Row title="Save the current look as a new theme" hint="The new theme gets a copy of everything that you see now, also of pictures, fonts and CSS.">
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
