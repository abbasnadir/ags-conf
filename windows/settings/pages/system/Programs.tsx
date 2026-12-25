// Which program does each job.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { currentTool, installedChoices, TOOL_IDS, ToolId, toolInfo } from "../../../../shared/lib/tools"
import { sh } from "../../../../shared/lib/util"
import { backlights } from "../../../../shared/services/devices/brightness"
import { canSwitchGpu } from "../../../../shared/services/devices/gpu"
import { regenerate } from "../../../../shared/services/look/theme"
import { restoreWallpaper } from "../../../../shared/services/look/wallpaper"
import { nightLight, setNightLightEnabled } from "../../../../shared/services/power/night-light"
import { settings } from "../../../../shared/settings/options"
import { Option } from "../../../../shared/settings/store"
import { Chips, TextField } from "../../rows/controls"
import { Disclosure, Section } from "../../rows/layout"

const { selected, custom } = settings.tools
const { searchUrl } = settings.launcher

const ENGINES = [
    { id: "https://duckduckgo.com/?q={query}", label: "DuckDuckGo" },
    { id: "https://www.google.com/search?q={query}", label: "Google" },
    { id: "https://search.brave.com/search?q={query}", label: "Brave" },
    { id: "https://www.bing.com/search?q={query}", label: "Bing" },
    { id: "https://www.startpage.com/do/search?q={query}", label: "Startpage" },
]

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
    const current = option.get((v) =>
        v === "custom" ? "Own command" : (installed.find((c) => c.id === v) ?? installed[0])?.label ?? "Not installed",
    )
    return (
        <Disclosure
            title={info.label}
            hint={info.hint}
            end={(<label class={installed.length ? "row-value" : "error-text"} label={current} />) as JSX.Element}
        >
            <Chips
                option={option}
                options={[
                    { id: "auto", label: "Automatic" },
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
            {missing.length > 0 && (
                <label class="hint" halign={Gtk.Align.START} xalign={0} wrap label={`Install one of these to use it: ${missing.join(", ")}`} />
            )}
        </Disclosure>
    )
}

const EVERYDAY: ToolId[] = ["terminal", "files", "links", "screenshot", "editor", "picker"]

/** Without a second GPU or a backlight there's nothing to choose. */
const useful = (id: ToolId) => (id === "gpu" ? canSwitchGpu : id === "brightness" ? backlights.length > 0 : true)

export function Programs() {
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={18}>
            <Section title="Programs" hint="Automatic picks one that is installed">
                {EVERYDAY.map((id) => (
                    <ToolRow id={id} />
                ))}
                <Disclosure
                    title="Web search"
                    hint="Used by the launcher"
                    end={
                        (
                            <label
                                class="row-value"
                                label={searchUrl.get((u) => ENGINES.find((e) => e.id === u)?.label ?? "Own address")}
                            />
                        ) as JSX.Element
                    }
                >
                    <Chips option={searchUrl} options={ENGINES} />
                    <box spacing={12}>
                        <label class="hint" label="Or your own, {query} is what you typed" hexpand halign={Gtk.Align.START} />
                        <TextField
                            option={searchUrl}
                            width={38}
                            parse={(text) => (/^https?:\/\/\S*\{query\}/.test(text.trim()) ? text.trim() : null)}
                        />
                    </box>
                </Disclosure>
            </Section>
            <Section folded title="Programs behind the scenes">
                {TOOL_IDS.filter((id) => !EVERYDAY.includes(id)).map((id) => (
                    <box visible={useful(id)} orientation={Gtk.Orientation.VERTICAL}>
                        <ToolRow id={id} />
                    </box>
                ))}
            </Section>
        </box>
    )
}
