// Which website the launcher searches with.
import { Gtk } from "ags/gtk4"
import { settings } from "../../../../shared/settings/options"
import { Chips, TextField } from "../../rows/controls"
import { Disclosure } from "../../rows/layout"

const { searchUrl } = settings.launcher

const ENGINES = [
    { id: "https://duckduckgo.com/?q={query}", label: "DuckDuckGo" },
    { id: "https://www.google.com/search?q={query}", label: "Google" },
    { id: "https://search.brave.com/search?q={query}", label: "Brave" },
    { id: "https://www.bing.com/search?q={query}", label: "Bing" },
    { id: "https://www.startpage.com/do/search?q={query}", label: "Startpage" },
]

export function WebSearch() {
    const engine = searchUrl.get((u) => ENGINES.find((e) => e.id === u)?.label ?? "Own address")
    return (
        <Disclosure title="Web search" end={(<label class="row-value" label={engine} />) as JSX.Element}>
            <Chips option={searchUrl} options={ENGINES} />
            <box spacing={12}>
                <label class="hint" label="You can also use your own address. Write {query} where your search goes." hexpand halign={Gtk.Align.START} />
                <TextField
                    option={searchUrl}
                    width={38}
                    parse={(text) => (/^https?:\/\/\S*\{query\}/.test(text.trim()) ? text.trim() : null)}
                />
            </box>
        </Disclosure>
    )
}
