// What came with ~/.config/ags-shell and could do harm: links, some settings, shortcuts and themes. Nothing of it is
// used before you allow it.
import { Gtk } from "ags/gtk4"
import { createComputed, For } from "gnim"
import Pango from "gi://Pango"
import { question, visible } from "../../../../shared/lib/questions"
import { allowLink, foundLinks, removeLink, sharedName } from "../../../../shared/lib/shared-folder"
import { answerShortcuts, describeShortcuts, newShortcuts, takeShortcuts } from "../../../../shared/services/desktop/shared-shortcuts"
import { themeToCheck } from "../../../../shared/services/desktop/to-check"
import { titleOf } from "../../../../shared/services/look/custom-css"
import { allowTheme, FolderTheme, isSameTheme } from "../../../../shared/services/look/theme-folders"
import { useRest, withoutStyles } from "../../../../shared/services/look/theme-in-use"
import { answer, waiting } from "../../../../shared/settings/store"
import { tell } from "../../feedback"
import { Block, Section } from "../../rows/layout"
import { BUTTON_ACTIONS } from "../power/PowerPage"
import { partsOf } from "../theme/ThemeQuestion"

type Question = { title: string; text: string | string[]; no: [string, () => void]; yes?: [string, () => void] }

const NAMES: Record<string, string> = {
    "launcher.searchUrl": "Web search, gets what you search for",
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
}

const ON_OFF = ["idle.enabled", "idle.whilePlaying", "lock.fingerprint", "lock.ownConfig"]

function describe(key: string, value: any): string {
    if (ON_OFF.includes(key)) return value ? "On" : "Off"
    if (key === "idle.lock") return value ? `After ${value} minutes` : "Never"
    if (key.startsWith("power.")) return BUTTON_ACTIONS.find((a) => a.id === value)?.label ?? String(value)
    return String(value) || "Default"
}

const settingQuestion = (key: string, value: unknown): Question => ({
    title: NAMES[key] ?? key,
    text: describe(key, value),
    no: ["Keep mine", () => answer(key, false)],
    yes: ["Use this", () => answer(key, true)],
})

function useShortcuts(keys: unknown) {
    answerShortcuts()
    takeShortcuts(keys).then(() => tell("You use these shortcuts now. You can undo this in Customize > Shortcuts"))
}

const shortcutQuestion = (keys: unknown): Question => ({
    title: "Shortcuts",
    text: describeShortcuts(keys),
    no: ["Keep mine", answerShortcuts],
    yes: ["Use these", () => useShortcuts(keys)],
})

const linkQuestion = (name: string, target: string): Question => ({
    title: `“${sharedName(name)}” is a link to another place`,
    text: target || "This link leads nowhere, so you can remove it.",
    no: ["Remove the link", () => removeLink(name)],
    yes: target ? ["Use it", () => allowLink(name)] : undefined,
})

const hasCommands = (theme: FolderTheme) => Object.keys(theme.commands ?? {}).length > 0

const themeQuestion = (theme: FolderTheme): Question => ({
    title: `Theme “${titleOf(theme)}”`,
    text: [
        ...partsOf(theme).map((p) => `${p.title}: ${p.text}`),
        ...(hasCommands(theme) ? ["Its commands stay off. To use them, pick the theme in Customize > Themes."] : []),
    ],
    no: ["Only use the colors", withoutStyles],
    yes: [
        hasCommands(theme) ? "Use all but the commands" : "Use everything",
        () => {
            if (!isSameTheme(theme)) return tell(`The files of “${titleOf(theme)}” have just changed. Check them again`, true)
            allowTheme(theme, false)
            useRest(false)
        },
    ],
})

const questions = createComputed((): Question[] => [
    ...(themeToCheck() ? [themeQuestion(themeToCheck()!)] : []),
    ...Object.entries(foundLinks()).map(([name, target]) => linkQuestion(name, target)),
    ...(newShortcuts() ? [shortcutQuestion(newShortcuts())] : []),
    ...Object.entries(waiting()).map(([key, value]) => settingQuestion(key, value)),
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
                    label="These came with your ags-shell folder. The shell won't use them until you allow them."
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
