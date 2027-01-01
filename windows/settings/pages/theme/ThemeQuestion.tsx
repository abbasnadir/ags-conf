// The pop-up with everything that a theme brings besides colors, before any of it is used.
import { Gtk } from "ags/gtk4"
import { createState, With } from "gnim"
import Pango from "gi://Pango"
import { question, visible } from "../../../../shared/lib/questions"
import { ellipsize } from "../../../../shared/lib/util"
import { titleOf } from "../../../../shared/services/look/custom-css"
import { FolderTheme, isChanges } from "../../../../shared/services/look/theme-folders"
import { MODULE_INFO } from "../../../../shared/settings/bar"
import { BarModule } from "../../../../shared/settings/bar-layouts"
import { popupOpen } from "../../../../shared/services/popups"
import { registerWindow } from "../../../../shared/services/windows"
import { Icon } from "../../../../shared/ui/Icon"
import { addFromCommand, allowAll, refuseTheme, themeQuestion } from "./own-themes"

const SHOWN = 8

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`
/** Says how many there are, so that nothing can hide behind a long list. */
function listed(files: string[]) {
    const names = files.slice(0, SHOWN).map((f) => visible(ellipsize(f.split("/").pop()!, 60)))
    return [...names, ...(files.length > SHOWN ? [`and ${files.length - SHOWN} more`] : [])].join(", ")
}

/** What a theme brings, for this question and the one in Customize > System */
export function partsOf(theme: FolderTheme) {
    const parts: { icon: string; title: string; text: string }[] = []
    if (theme.pictures.length) parts.push({ icon: "image", title: count(theme.pictures.length, "picture"), text: listed(theme.pictures) })
    if (theme.css.length) parts.push({ icon: "css", title: count(theme.css.length, "style"), text: "Styles can't run commands on your PC, but they can change or hide anything in the shell." })
    if (theme.fonts.length) parts.push({ icon: "text_fields", title: count(theme.fonts.length, "font"), text: listed(theme.fonts) })
    return parts
}

function Part({ icon, title, text }: { icon: string; title: string; text: string }) {
    return (
        <box spacing={12}>
            <box valign={Gtk.Align.START}>
                <Icon name={icon} size={20} />
            </box>
            <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                <label label={title} xalign={0} />
                <label class="hint" label={text} xalign={0} maxWidthChars={58} wrap wrapMode={Pango.WrapMode.WORD_CHAR} />
            </box>
        </box>
    )
}

function commandPlace(place: string) {
    const [, id, button] = place.split(":")
    return `${button === "middle" ? "Middle" : "Right"} click on ${MODULE_INFO[id as BarModule]?.label ?? id}`
}

function Question({ theme }: { theme: FolderTheme }) {
    const commands = Object.entries(theme.commands ?? {})
    const [withCommands, setWithCommands] = createState(false)
    return (
        <box
            class="web-question"
            orientation={Gtk.Orientation.VERTICAL}
            spacing={12}
            hexpand
            vexpand
            halign={Gtk.Align.CENTER}
            valign={Gtk.Align.CENTER}
            widthRequest={560}
            $={question}
        >
            <label class="web-question-title" label={isChanges(theme) ? `Use the changes to “${visible(titleOf(theme))}”?` : `Use everything in “${visible(titleOf(theme))}”?`} xalign={0} maxWidthChars={64} wrap />
            <label label="The colors and the layout of this theme are already on." xalign={0} />
            <scrolledwindow hscrollbarPolicy={Gtk.PolicyType.NEVER} propagateNaturalHeight maxContentHeight={330}>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={10}>
                    {partsOf(theme).map((part) => (
                        <Part {...part} />
                    ))}
                    {commands.map(([place, run]) => (
                        <Part icon="terminal" title={visible(commandPlace(place))} text={visible(run)} />
                    ))}
                </box>
            </scrolledwindow>
            {commands.length > 0 && (
                <box spacing={12}>
                    <label
                        label="Also use the commands. A command can do anything on your PC that you can, so only allow commands that you know."
                        xalign={0}
                        hexpand
                        maxWidthChars={56}
                        wrap
                    />
                    <switch valign={Gtk.Align.CENTER} onNotifyActive={(self) => setWithCommands(self.active)} />
                </box>
            )}
            <label
                label={
                    isChanges(theme)
                        ? "These changes are in ~/.config/ags-shell and didn't come with the shell. Only use everything if you made them, or if you trust the person who did."
                        : "Only use everything if you trust the person who made this theme."
                }
                xalign={0} maxWidthChars={64} wrap />
            <box spacing={8} halign={Gtk.Align.END}>
                <button class="pill-button" onClicked={() => refuseTheme()}>
                    <label label="Only colors and layout" />
                </button>
                <button class="pill-button" onClicked={() => allowAll(withCommands.peek())}>
                    <label label={withCommands((c) => (commands.length && !c ? "Use all but the commands" : "Use everything"))} />
                </button>
            </box>
        </box>
    )
}

export function ThemeQuestion(_: { $type?: string }) {
    registerWindow({ addTheme: addFromCommand })
    popupOpen("settings").subscribe(() => popupOpen("settings").peek() || refuseTheme())
    return (
        <box visible={themeQuestion((q) => q !== null)} class="web-question-shade">
            <With value={themeQuestion}>{(theme) => theme && <Question theme={theme} />}</With>
        </box>
    )
}
