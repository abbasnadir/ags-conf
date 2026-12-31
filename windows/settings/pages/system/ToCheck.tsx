// What came with ~/.config/ags-shell and could do harm: links, some settings, commands and chats. Nothing of it is used
// before you allow it.
import { Gtk } from "ags/gtk4"
import { createComputed, For } from "gnim"
import Pango from "gi://Pango"
import { prettyKeys } from "../../../../shared/lib/keys"
import { question, visible } from "../../../../shared/lib/questions"
import { allowLink, foundLinks, removeLink, sharedName } from "../../../../shared/lib/shared-folder"
import { TOOL_IDS, ToolId, toolInfo } from "../../../../shared/lib/tools"
import { foundChats, removeFoundChats, takeChats } from "../../../../shared/services/desktop/ai/history"
import { isInFile, setHyprChanges } from "../../../../shared/services/desktop/hyprland-keys"
import { answerShortcuts, describeShortcuts, newShortcuts, takeShortcuts } from "../../../../shared/services/desktop/shared-shortcuts"
import { addTasks } from "../../../../shared/services/desktop/tasks"
import { themeToCheck } from "../../../../shared/services/desktop/to-check"
import { loadThemeFonts } from "../../../../shared/services/look/custom-css"
import { allowTheme, FolderTheme } from "../../../../shared/services/look/theme-folders"
import { MODULE_INFO } from "../../../../shared/settings/bar"
import { BarModule } from "../../../../shared/settings/bar-layouts"
import { allowCommand, dismissCommand, FoundCommand, foundCommands } from "../../../../shared/settings/commands"
import { settings } from "../../../../shared/settings/options"
import { answer, waiting } from "../../../../shared/settings/store"
import { Task } from "../../../../shared/settings/types"
import { ellipsize } from "../../../../shared/lib/util"
import { tell } from "../../feedback"
import { Block, Section } from "../../rows/layout"
import { partsOf } from "../theme/ThemeQuestion"

type Question = { title: string; text: string | string[]; no: [string, () => void]; yes?: [string, () => void] }

const NAMES: Record<string, string> = {
    "launcher.searchUrl": "Web search, gets what you search for",
    "ai.systemPrompt": "Instructions for the AI chat",
    "hardware.fanPath": "Fan control",
    "hardware.fanAuto": "Value for automatic fans",
    "hardware.fanMax": "Value for full fan speed",
    "power.powerButton": "Power button",
    "power.sleepButton": "Sleep button",
    "power.lid": "Closing the lid",
    "idle.enabled": "Locking and sleeping when you are away",
    "idle.lock": "Lock without input",
    "idle.whilePlaying": "Locking and sleeping while music or a video plays",
    "lock.fingerprint": "Unlocking with a fingerprint",
    "lock.ownConfig": "Your own hyprlock.conf for the lock screen",
    "shortcuts.hyprlandFirst": "Keys that follow your hyprland.lua instead of the shell",
    "shortcuts.hyprland": "Changes to the shortcuts in your hyprland.lua",
    todo: "Tasks",
}

/** Says how many there are, so that nothing can hide behind a long list. */
function listed(all: string[], most: number, separator = ", ") {
    const rest = all.length - most
    return [...all.slice(0, most).map((t) => ellipsize(t, 200)), ...(rest > 0 ? [`and ${rest} more`] : [])].join(separator)
}

const ON_OFF = ["idle.enabled", "idle.whilePlaying", "lock.fingerprint", "lock.ownConfig"]

function describe(key: string, value: any): string {
    if (key === "shortcuts.hyprland") {
        const [here, others] = [true, false].map((inFile) => Object.entries(value).filter(([id]) => isInFile(id) === inFile))
        const changes = here.map(([id, keys]) => `${prettyKeys(id.split(" @")[0])}: ${keys ? prettyKeys(String(keys)) : "off"}`)
        if (others.length) changes.push(`${others.length} for shortcuts that you don't have`)
        return changes.join(", ") || "None, so yours are undone"
    }
    if (key === "shortcuts.hyprlandFirst") return listed(value.map(prettyKeys), 50) || "None, so the shell uses all of its keys"
    if (key === "todo") return `${value.length}: ${listed(value.map((t: { text: string }) => t.text), 20)}`
    if (ON_OFF.includes(key)) return value ? "On" : "Off"
    if (key === "idle.lock") return value ? `After ${value} minutes` : "Never"
    return String(value) || "Default"
}

function use(key: string) {
    const before = settings.hyprShortcuts.peek()
    if (key === "todo") addTasks(waiting.peek().todo as Task[])
    answer(key, true)
    // These are also told to Hyprland.
    if (key === "shortcuts.hyprland") setHyprChanges(settings.hyprShortcuts.peek(), before)
}

const settingQuestion = (key: string, value: unknown): Question => ({
    title: NAMES[key] ?? key,
    text: describe(key, value),
    no: ["Keep mine", () => answer(key, false)],
    yes: ["Use this", () => use(key)],
})

function useShortcuts(keys: unknown, answered: () => void) {
    answered()
    takeShortcuts(keys).then(() => tell("You use these shortcuts now. You can undo this in Customize > Shortcuts"))
}

const shortcutQuestion = (keys: unknown, answered: () => void): Question => ({
    title: "Shortcuts",
    text: describeShortcuts(keys),
    no: ["Keep mine", answered],
    yes: ["Use these", () => useShortcuts(keys, answered)],
})

const linkQuestion = (name: string, target: string): Question => ({
    title: `“${sharedName(name)}” is a link to another place`,
    text: target || "This link leads nowhere, so you can remove it.",
    no: ["Remove the link", () => removeLink(name)],
    yes: target ? ["Use it", () => allowLink(name)] : undefined,
})

const chatQuestion = (count: number): Question => ({
    title: count === 1 ? "An AI chat" : `${count} AI chats`,
    text: "Only take over these chats if they are yours.",
    no: ["Move to trash", removeFoundChats],
    yes: ["Take over", takeChats],
})

function commandPlace({ place, label, keys }: FoundCommand) {
    const [kind, id, button] = place.split(":")
    if (kind === "tool") return TOOL_IDS.includes(id as ToolId) ? toolInfo(id as ToolId).label : id
    if (kind === "item") return `${button === "middle" ? "Middle" : "Right"} click on ${MODULE_INFO[id as BarModule]?.label ?? id}`
    return ["Shortcut", keys && prettyKeys(keys), label && `“${label}”`].filter(Boolean).join(" ")
}

const commandQuestion = (c: FoundCommand): Question => ({
    title: `Command: ${commandPlace(c)}`,
    text: c.run,
    no: ["Remove", () => (dismissCommand(c), tell("Command removed"))],
    yes: ["Allow", () => (allowCommand(c), tell("You can use the command now"))],
})

/** Its commands aren't used from here. For those, pick the theme in Customize > Personalization. */
const themeQuestion = (theme: FolderTheme): Question => ({
    title: `Theme “${theme.name}”`,
    text: partsOf(theme).map((p) => `${p.title}: ${p.text}`),
    no: ["Only use the colors", () => settings.theme.style.set("")],
    yes: [
        "Use everything",
        () => {
            loadThemeFonts(theme)
            allowTheme(theme, false)
        },
    ],
})

const questions = createComputed((): Question[] => [
    ...(themeToCheck() ? [themeQuestion(themeToCheck()!)] : []),
    ...Object.entries(foundLinks()).map(([name, target]) => linkQuestion(name, target)),
    ...(newShortcuts() ? [shortcutQuestion(newShortcuts(), answerShortcuts)] : []),
    ...Object.entries(waiting()).map(([key, value]) =>
        key === "shortcuts" ? shortcutQuestion(value, () => answer(key, false)) : settingQuestion(key, value),
    ),
    ...foundCommands().map(commandQuestion),
    ...(foundChats() ? [chatQuestion(foundChats())] : []),
])

const pill = ([label, onClicked]: [string, () => void]) => (
    <button class="pill-button" valign={Gtk.Align.CENTER} onClicked={onClicked}>
        <label label={label} />
    </button>
)

export function ToCheck() {
    return (
        <Section
            title="Check these first"
            visible={questions((q) => q.length > 0)}
        >
            <box orientation={Gtk.Orientation.VERTICAL} class="settings-rows" $={question}>
                <label
                    label="These came with your ags-shell folder. The shell won't use them until you allow them. Only allow commands that you know, because a command can do anything on your PC that you can."
                    xalign={0}
                    wrap
                />
                <For each={questions}>
                    {(q: Question) => (
                        <Block title={visible(q.title)}>
                            <label label={[q.text].flat().map(visible).join("\n")} xalign={0} wrap wrapMode={Pango.WrapMode.WORD_CHAR} />
                            <box spacing={6} halign={Gtk.Align.END}>
                                {pill(q.no)}
                                {q.yes && pill(q.yes)}
                            </box>
                        </Block>
                    )}
                </For>
            </box>
        </Section>
    )
}
