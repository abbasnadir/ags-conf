// Which program does each job.
import { Gtk } from "ags/gtk4"
import { createComputed } from "gnim"
import { currentTool, installedChoices, ownCommand, TOOL_IDS, ToolId, toolInfo } from "../../../../shared/lib/tools"
import { sh } from "../../../../shared/lib/util"
import { backlights } from "../../../../shared/services/devices/brightness"
import { canSwitchGpu } from "../../../../shared/services/devices/gpu"
import { regenerate } from "../../../../shared/services/look/theme"
import { restoreWallpaper } from "../../../../shared/services/look/wallpaper"
import { restartNightLight } from "../../../../shared/services/power/night-light"
import { settings } from "../../../../shared/settings/options"
import { Option } from "../../../../shared/settings/store"
import { tell, tellCommand } from "../../feedback"
import { Chips, TextField } from "../../rows/controls"
import { Disclosure, Section } from "../../rows/layout"

const { selected } = settings.tools

function selectedOption(id: ToolId): Option<string> {
    const get = createComputed(() => selected()[id] ?? "auto")
    const option = (() => get()) as Option<string>
    option.get = get
    option.peek = () => get.peek()
    option.set = (value) => {
        selected.set({ ...selected.peek(), [id]: value })
        restart(id)
    }
    return option
}

function commandField(id: ToolId): Option<string> {
    const option = ownCommand(id)
    return Object.assign(() => option(), {
        get: option.get,
        peek: option.peek,
        set(value: string) {
            option.set(value)
            restart(id)
        },
    })
}

/** Tools that keep running have to be replaced right away. */
async function restart(id: ToolId) {
    if (id === "palette") regenerate()
    if (id === "wallpaper") {
        const others = ["awww-daemon", "swww-daemon", "hyprpaper", "swaybg"].filter((p) => !p.startsWith(currentTool(id)?.id ?? "-"))
        await sh(["bash", "-c", `pkill -x '${others.join("|")}' || true`])
        restoreWallpaper()
    }
    if (id === "nightlight") restartNightLight()
}

export function ToolRow({ id }: { id: ToolId }) {
    const info = toolInfo(id)
    const installed = installedChoices(id)
    const missing = info.choices.filter((c) => !installed.includes(c)).map((c) => c.label)
    const option = selectedOption(id)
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
                    { id: "auto", label: "Default" },
                    ...installed.map((c) => ({ id: c.id, label: c.label })),
                    ...(info.fixed ? [] : [{ id: "custom", label: "Own command" }]),
                ]}
            />
            <box visible={option.get((v) => v === "custom")} orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                <TextField
                    hexpand
                    option={commandField(id)}
                    placeholder={installed[0]?.run.length < 90 ? installed[0].run : "Any command"}
                    onSaved={(run) => (run ? tellCommand(run, `Command for “${info.label}” saved`) : tell("Removed, so the default is used"))}
                />
                <label
                    class="hint"
                    halign={Gtk.Align.START}
                    xalign={0}
                    wrap
                    label={["You can enter any command. Press Enter to save it.", info.ownHint, info.vars.length > 0 && `You can use these placeholders: ${info.vars.map((v) => `{${v}}`).join(" ")}`].filter(Boolean).join(" ")}
                />
            </box>
            {missing.length > 0 && (
                <label class="hint" halign={Gtk.Align.START} xalign={0} wrap label={`You can choose these after you install them: ${missing.join(", ")}`} />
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
            <Section title="Programs" hint="The shell uses the first installed program until you choose one.">
                {EVERYDAY.map((id) => (
                    <ToolRow id={id} />
                ))}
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
