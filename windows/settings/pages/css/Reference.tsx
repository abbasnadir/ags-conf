// Searchable list of everything that can be styled.
import { Gtk } from "ags/gtk4"
import { createState } from "gnim"
import { Block, Section } from "../../rows/layout"
import { reference } from "./docs"

export function Reference({ onPick, onFind }: { onPick: (code: string) => void; onFind: () => void }) {
    const [query, setQuery] = createState("")
    const matches = (text: string) => query((q) => text.toLowerCase().includes(q))
    return (
        <Section title="What you can change" hint="Click a line to add it to your style below">
            <Block>
                <box spacing={8}>
                    <entry
                        hexpand
                        placeholderText="Search, e.g. clock, hover or color"
                        onNotifyText={(self) => setQuery(self.text.trim().toLowerCase())}
                    />
                    <button
                        class="pill-button"
                        valign={Gtk.Align.CENTER}
                        tooltipText="Shows the name and the CSS of what is under the mouse"
                        onClicked={onFind}
                    >
                        <label label="Point at it" />
                    </button>
                </box>
                <scrolledwindow class="css-reference" heightRequest={200} hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                    <box orientation={Gtk.Orientation.VERTICAL}>
                        {reference().map((g) => {
                            const all = [g.title, ...g.entries.map((e) => `${e.code} ${e.text}`)].join("\n")
                            return (
                                <box orientation={Gtk.Orientation.VERTICAL} visible={matches(all)}>
                                    <label class="css-group" label={g.title} xalign={0} />
                                    {g.text && <label class="hint css-group-text" label={g.text.trim()} xalign={0} wrap />}
                                    {g.entries.map((e) => (
                                        <button
                                            class="css-entry"
                                            visible={matches(`${g.title} ${e.code} ${e.text}`)}
                                            onClicked={() => onPick(e.code)}
                                        >
                                            <box spacing={12} homogeneous>
                                                <label class="css-code" label={e.code} tooltipText={e.code} xalign={0} ellipsize={3} />
                                                <label class="hint" label={e.text} xalign={0} wrap />
                                            </box>
                                        </button>
                                    ))}
                                </box>
                            )
                        })}
                    </box>
                </scrolledwindow>
            </Block>
        </Section>
    )
}
