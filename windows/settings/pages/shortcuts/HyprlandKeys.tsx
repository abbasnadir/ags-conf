// Shortcuts of Hyprland itself.
import { Gtk } from "ags/gtk4"
import { createState, createComputed, For } from "gnim"
import {
    changeHyprKey,
    describeKey,
    HyprKey,
    hyprKeys,
    KEY_GROUPS,
    keyGroup,
    loadHyprKeys,
    releaseHyprKey,
} from "../../../../shared/services/desktop/hyprland-keys"
import { prettyKeys, releaseShortcut, shellUser } from "../../../../shared/services/desktop/shortcuts"
import { Icon } from "../../../../shared/ui/Icon"
import ShortcutRow from "../../rows/ShortcutRow"
import { Block, Disclosure, Page, Section } from "../../rows/layout"
import { option } from "./option"

const [showHyprland, setShowHyprland] = createState(false)
export { showHyprland }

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

export function HyprlandKeys() {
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

export function HyprlandLink() {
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
