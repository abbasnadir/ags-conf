import { createComputed } from "gnim"
import { Option, settings } from "../../lib/settings"
import { ACTIONS } from "../../services/shortcuts"
import { Page, Section } from "./common"
import ShortcutRow from "./ShortcutRow"

function actionOption(id: string, fallback: string): Option<string> {
    const get = createComputed(() => settings.shortcuts()[id] ?? fallback)
    const option = (() => get()) as Option<string>
    option.get = get
    option.peek = () => get.peek()
    option.set = (keys) => settings.shortcuts.set({ ...settings.shortcuts.peek(), [id]: keys })
    return option
}

const GROUPS = [
    { title: "Open", ids: ["launcher", "overview", "sidebar", "laptop", "ai", "settings", "session", "lock"] },
    { title: "Look", ids: ["wallpaper", "random-wallpaper", "theme"] },
    { title: "Screenshots", ids: ["screenshot", "screenshot-screen"] },
]

export default function ShortcutsPage() {
    return (
        <Page title="Shortcuts" hint="Click one, then press the new keys. Workspaces have their own on the Workspaces page.">
            {GROUPS.map((g) => (
                <Section title={g.title}>
                    {ACTIONS.filter((a) => g.ids.includes(a.id)).map((a) => (
                        <ShortcutRow title={a.label} option={actionOption(a.id, a.keys)} fallback={a.keys} />
                    ))}
                </Section>
            ))}
        </Page>
    )
}
