import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { Option, settings } from "../../lib/settings"
import { TOOL_IDS, ToolId, currentTool, installedChoices, toolInfo } from "../../lib/tools"
import { sh } from "../../lib/util"
import { nightLight, setNightLightEnabled } from "../../services/system"
import { regenerate } from "../../services/theme"
import { restoreWallpaper } from "../../services/wallpaper"
import { ChipsRow, Section, TextField, TextRow } from "./common"

const { selected, custom } = settings.tools

function entryOption(map: Option<Record<string, string>>, id: ToolId, fallback: string): Option<string> {
    const get = createComputed(() => map()[id] ?? fallback)
    const option = (() => get()) as Option<string>
    option.get = get
    option.peek = () => get.peek()
    option.set = (value) => {
        map.set({ ...map.peek(), [id]: value })
        restart(id)
    }
    return option
}

/** Tools that keep running have to be replaced right away. */
async function restart(id: ToolId) {
    if (id === "palette") regenerate()
    if (id === "wallpaper") {
        const others = ["awww-daemon", "swww-daemon", "hyprpaper", "swaybg"].filter((p) => !p.startsWith(currentTool(id)?.id ?? "-"))
        await sh(["bash", "-c", `pkill -x '${others.join("|")}' || true`])
        restoreWallpaper()
    }
    if (id === "nightlight" && nightLight.peek()) {
        setNightLightEnabled(false)
        setNightLightEnabled(true)
    }
}

function ToolRow({ id }: { id: ToolId }) {
    const info = toolInfo(id)
    const installed = installedChoices(id)
    const missing = info.choices.filter((c) => !installed.includes(c)).map((c) => c.label)
    const option = entryOption(selected, id, "auto")
    const hint = [
        info.hint,
        installed.length === 0 && "Nothing installed for this yet",
        missing.length > 0 && `Also works with ${missing.join(", ")}`,
    ]
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={6}>
            <ChipsRow
                title={info.label}
                hint={hint.filter(Boolean).join(". ")}
                option={option}
                options={[
                    { id: "auto", label: installed[0] ? `Automatic (${installed[0].label})` : "Automatic" },
                    ...installed.map((c) => ({ id: c.id, label: c.label })),
                    ...(info.fixed ? [] : [{ id: "custom", label: "Own command" }]),
                ]}
            />
            <box visible={option.get((v) => v === "custom")} orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                <TextField
                    hexpand
                    option={entryOption(custom, id, "")}
                    placeholder={installed[0]?.run.length < 90 ? installed[0].run : "Command"}
                />
                {info.vars.length > 0 && (
                    <label
                        class="hint"
                        halign={Gtk.Align.START}
                        label={`Filled in for you: ${info.vars.map((v) => `{${v}}`).join(" ")}`}
                    />
                )}
            </box>
        </box>
    )
}

export default function ToolsPage() {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
            <Section title="Programs">
                <label
                    class="hint"
                    wrap
                    xalign={0}
                    label="Choose which program does each job. Automatic uses the first one that is installed."
                />
                {TOOL_IDS.map((id) => (
                    <ToolRow id={id} />
                ))}
            </Section>
            <Section title="Launcher">
                <ChipsRow
                    title="Web search"
                    option={settings.launcher.searchUrl}
                    options={[
                        { id: "https://duckduckgo.com/?q={query}", label: "DuckDuckGo" },
                        { id: "https://www.google.com/search?q={query}", label: "Google" },
                        { id: "https://search.brave.com/search?q={query}", label: "Brave" },
                        { id: "https://www.bing.com/search?q={query}", label: "Bing" },
                        { id: "https://www.startpage.com/do/search?q={query}", label: "Startpage" },
                    ]}
                />
                <TextRow
                    title="Address"
                    hint="{query} is what you typed"
                    option={settings.launcher.searchUrl}
                    width={38}
                    parse={(text) => (/^https?:\/\/\S*\{query\}/.test(text.trim()) ? text.trim() : null)}
                />
            </Section>
        </box>
    )
}
