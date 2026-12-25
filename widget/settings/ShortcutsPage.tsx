import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { createComputed, For, createState, With } from "gnim"
import {
    changeHyprKey,
    describeKey,
    HyprKey,
    hyprKeys,
    KEY_GROUPS,
    keyGroup,
    loadHyprKeys,
    releaseHyprKey,
} from "../../shared/services/desktop/hyprland-keys"
import { ACTIONS, prettyKeys, releaseShortcut, shellUser } from "../../shared/services/desktop/shortcuts"
import { settings } from "../../shared/settings/options"
import { Option } from "../../shared/settings/store"
import { Icon } from "../../shared/ui/Icon"
import ShortcutRow from "./ShortcutRow"
import { Block, Disclosure, Page, Section } from "./common"

function option<T>(read: () => T, set: (value: T) => void): Option<T> {
    const get = createComputed(read)
    const o = (() => get()) as Option<T>
    o.get = get
    o.peek = () => get.peek()
    o.set = set
    return o
}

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

// ----------------------------------------------------------------------------- hyprland.lua
const [showHyprland, setShowHyprland] = createState(false)

/** Leaves the detail screen; false when it wasn't open. */
export function closeHyprland() {
    const open = showHyprland.peek()
    setShowHyprland(false)
    return open
}

function KeyRow({ id }: { id: string }) {
    const key = hyprKeys.peek()!.find((k) => k.id === id)!
    return (
        <ShortcutRow
            title={describeKey(key)}
            hint={key.taken ? `Replaced by ${shellUser(key.now) ?? "a shortcut of the shell"}` : undefined}
            option={option(
                () => hyprKeys()?.find((k) => k.id === id)?.now ?? "",
                (keys) => void changeHyprKey(id, keys),
            )}
            fallback={key.keys}
            release={(keys) => {
                releaseShortcut(keys)
                releaseHyprKey(keys, id)
            }}
        />
    )
}

function HyprlandKeys() {
    const [query, setQuery] = createState("")
    const searching = query((q) => q.trim() !== "")
    // Rows only change when shortcuts come, go or get taken, not with every new key.
    const rows = (pick: (k: HyprKey) => boolean) =>
        createComputed(() => (hyprKeys() ?? []).filter(pick).map((k) => `${k.taken ? 1 : 0}${k.id}`))
    const list = (items: ReturnType<typeof rows>) => (
        <box orientation={Gtk.Orientation.VERTICAL} class="settings-rows">
            <For each={items}>{(row: string) => <KeyRow id={row.slice(1)} />}</For>
        </box>
    )
    const found = rows((k) => {
        const words = query().toLowerCase().trim()
        return words !== "" && `${describeKey(k)} ${prettyKeys(k.now)}`.toLowerCase().includes(words)
    })
    const missing = hyprKeys((k) => k === null)
    return (
        <Page title="Hyprland shortcuts" hint="The ones in hyprland.lua. That file stays as it is." onBack={closeHyprland}>
            <Section visible={missing}>
                <Block
                    title="One line is missing in your hyprland.lua"
                    hint={'Link system/before.lua as the README says and make this the first line:\npcall(require, "ags.before")'}
                />
            </Section>
            <box class="search-field" spacing={8} visible={missing((m) => !m)}>
                <Icon name="search" size={18} class="dim" />
                <entry hexpand placeholderText="Search by name or keys" onNotifyText={(self) => setQuery(self.text)} />
            </box>
            <Section visible={searching}>
                {list(found)}
                <Block title="Nothing found" visible={found((f) => f.length === 0)} />
            </Section>
            <Section visible={createComputed(() => !missing() && !searching())}>
                {KEY_GROUPS.map((group) => {
                    const items = rows((k) => keyGroup(k) === group)
                    return (
                        <Disclosure
                            title={group}
                            visible={items((i) => i.length > 0)}
                            end={(<label class="row-value" label={items((i) => String(i.length))} />) as JSX.Element}
                        >
                            {list(items)}
                        </Disclosure>
                    )
                })}
            </Section>
        </Page>
    )
}

function HyprlandLink() {
    return (
        <Section title="Everything else">
            <box class="settings-row">
                <button
                    class="disclosure"
                    hexpand
                    onClicked={() => {
                        loadHyprKeys().then(() => setShowHyprland(true))
                    }}
                >
                    <box spacing={12}>
                        <Icon name="keyboard_command_key" size={20} class="accent" />
                        <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                            <label class="settings-title" label="Hyprland shortcuts" halign={Gtk.Align.START} />
                            <label class="hint" label="Windows, programs, workspaces, media keys" halign={Gtk.Align.START} />
                        </box>
                        <Icon name="chevron_right" size={20} class="dim" />
                    </box>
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
