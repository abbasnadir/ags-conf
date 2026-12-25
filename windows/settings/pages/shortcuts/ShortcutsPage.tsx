// Customize > Shortcuts.
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { For, With } from "gnim"
import { loadHyprKeys } from "../../../../shared/services/desktop/hyprland-keys"
import { ACTIONS } from "../../../../shared/services/desktop/shortcuts"
import { settings } from "../../../../shared/settings/options"
import ShortcutRow from "../../rows/ShortcutRow"
import { Disclosure, Page, Section } from "../../rows/layout"
import { HyprlandKeys, HyprlandLink, showHyprland } from "./HyprlandKeys"
import { option } from "./option"

const actionOption = (id: string, fallback: string) =>
    option(
        () => settings.shortcuts()[id] ?? fallback,
        (keys) => settings.shortcuts.set({ ...settings.shortcuts.peek(), [id]: keys }),
    )

const GROUPS = [
    { title: "Open", ids: ["launcher", "overview", "sidebar", "laptop", "media", "ai", "settings"] },
    { title: "Power", ids: ["session", "lock", "sleep"], more: ["screen-off", "caffeine", "hibernate", "logout", "reboot", "poweroff"] },
    { title: "Look", ids: ["wallpaper", "random-wallpaper", "theme"] },
    { title: "Screenshots", ids: ["screenshot", "screenshot-screen"] },
]

function ActionRow({ id }: { id: string }) {
    const a = ACTIONS.find((x) => x.id === id)!
    return <ShortcutRow title={a.label} option={actionOption(id, a.keys)} fallback={a.keys} />
}

// ----------------------------------------------------------------------------- own commands
function Commands() {
    const { commands } = settings
    let entry: Gtk.Entry
    const add = () => {
        const command = entry.text.trim()
        if (!command) return entry.grab_focus()
        commands.set([...commands.peek(), { id: GLib.uuid_string_random().slice(0, 8), command, keys: "" }])
        entry.text = ""
    }
    return (
        <Section title="Your own" hint="Start any program or command with a shortcut">
            <box orientation={Gtk.Orientation.VERTICAL} class="settings-rows">
                <For each={commands.get((list) => list.map((c) => c.id))}>
                    {(id: string) => (
                        <ShortcutRow
                            title={commands.peek().find((c) => c.id === id)?.command ?? ""}
                            option={option(
                                () => commands().find((c) => c.id === id)?.keys ?? "",
                                (keys) => commands.set(commands.peek().map((c) => (c.id === id ? { ...c, keys } : c))),
                            )}
                            onDelete={() => commands.set(commands.peek().filter((c) => c.id !== id))}
                        />
                    )}
                </For>
            </box>
            <box class="settings-row" spacing={6}>
                <entry hexpand placeholderText="Command, e.g. firefox" $={(self) => (entry = self)} onActivate={add} />
                <button class="pill-button" onClicked={add} valign={Gtk.Align.CENTER}>
                    <label label="Add" />
                </button>
            </box>
        </Section>
    )
}

export default function ShortcutsPage() {
    // So that a new shortcut can be compared with them
    loadHyprKeys()
    return (
        <box>
            <Page
                title="Shortcuts"
                hint="Click one, then press the new keys. Workspaces have their own on the Workspaces page."
                visible={showHyprland((s) => !s)}
            >
                {GROUPS.map((g) => (
                    <Section title={g.title}>
                        {g.ids.map((id) => (
                            <ActionRow id={id} />
                        ))}
                        <Disclosure title="More" visible={!!g.more}>
                            {(g.more ?? []).map((id) => (
                                <ActionRow id={id} />
                            ))}
                        </Disclosure>
                    </Section>
                ))}
                <Commands />
                <HyprlandLink />
            </Page>
            <box visible={showHyprland} hexpand>
                <With value={showHyprland}>{(open) => open && <HyprlandKeys />}</With>
            </box>
        </box>
    )
}
