import { createComputed } from "gnim"
import { Option, settings } from "../../lib/settings"
import { ACTIONS } from "../../services/shortcuts"
import { Section } from "./common"
import ShortcutRow from "./ShortcutRow"

function actionOption(id: string, fallback: string): Option<string> {
    const get = createComputed(() => settings.shortcuts()[id] ?? fallback)
    const option = (() => get()) as Option<string>
    option.get = get
    option.peek = () => get.peek()
    option.set = (keys) => settings.shortcuts.set({ ...settings.shortcuts.peek(), [id]: keys })
    return option
}

export default function ShortcutsPage() {
    return (
        <Section title="Shortcuts">
            <label
                class="hint"
                wrap
                xalign={0}
                label="Click a shortcut, then press the new keys. Shortcuts for workspaces are on the Workspaces page."
            />
            {ACTIONS.map((a) => (
                <ShortcutRow title={a.label} option={actionOption(a.id, a.keys)} fallback={a.keys} />
            ))}
        </Section>
    )
}
