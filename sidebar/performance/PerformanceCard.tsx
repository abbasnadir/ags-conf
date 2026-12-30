// Power profile, fans, GPU and temperatures.
import { Gtk } from "ags/gtk4"
import { createState, Accessor, createComputed, With } from "gnim"
import { batteryPresent } from "../../shared/services/devices/battery"
import { fanMode, hasCoolerControl, hasFanControl, openCoolerControl, setFan } from "../../shared/services/devices/fans"
import { canSwitchGpu, GpuMode, gpuMode, gpuPending, switchGpuMode } from "../../shared/services/devices/gpu"
import { modelName } from "../../shared/services/devices/hardware"
import {
    powerProfile,
    PowerProfile,
    profileChoices,
    setPowerProfile,
} from "../../shared/services/devices/power-profile"
import { fanCount, hasGpuSensor, sensors } from "../../shared/services/devices/sensors"
import { closePopup } from "../../shared/services/popups"
import { applyPreset, Preset, preset } from "../../shared/services/power/presets"
import { animated } from "../../shared/settings/animations"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"
import { Segmented } from "../../shared/ui/Segmented"

const [expanded, setPerformanceExpanded] = createState(false)
export { setPerformanceExpanded }

function Stat({ icon, label, value }: { icon: string; label: string; value: Accessor<string> }) {
    return (
        <box class="stat" orientation={Gtk.Orientation.VERTICAL} hexpand>
            <box spacing={4} halign={Gtk.Align.CENTER}>
                <Icon name={icon} size={16} class="dim" />
                <label class="stat-label" label={label} />
            </box>
            <label class="stat-value" label={value} />
        </box>
    )
}

export default function PerformanceCard() {
    const { showSensors, showFans, showGpu } = settings.hardware
    const [notice, setNotice] = createState("")
    const flash = (msg: string) => {
        setNotice(msg)
        setTimeout(() => setNotice(""), 6000)
    }

    const profileOptions = [
        { id: "power-saver" as const, label: "Saver", icon: "eco" },
        { id: "balanced" as const, label: "Balanced", icon: "balance" },
        { id: "performance" as const, label: "Performance", icon: "bolt" },
    ].filter((o) => profileChoices.includes(o.id))

    const fmtTemp = (t: number | null) => (t === null ? "sleeping" : t > 0 ? `${Math.round(t)}°C` : "—")
    const fmtRpm = (r: number) => (r > 0 ? `${r}` : "0")

    const summary = createComputed(() => {
        const s = sensors()
        const p = powerProfile()
        const name = profileOptions.find((o) => o.id === p)?.label ?? ""
        return [name, `CPU ${fmtTemp(s.cpu)}`, fanCount ? `${fmtRpm(s.fans[0])} rpm` : ""].filter(Boolean).join(" · ")
    })

    return (
        <box class="card laptop-card" orientation={Gtk.Orientation.VERTICAL}>
            <button class="card-header" onClicked={() => setPerformanceExpanded(!expanded.peek())}>
                <box spacing={10}>
                    <Icon name="laptop_chromebook" size={20} class="accent" />
                    <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                        <label class="card-title" label={modelName((n) => `${n} controls`)} halign={Gtk.Align.START} />
                        <label class="card-subtitle" label={summary} halign={Gtk.Align.START} ellipsize={3} />
                    </box>
                    <Icon name={expanded((e) => (e ? "expand_less" : "expand_more"))} size={20} />
                </box>
            </button>

            <revealer
                revealChild={expanded}
                transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN}
                transitionDuration={animated(250)}
            >
                <box orientation={Gtk.Orientation.VERTICAL} spacing={10} marginTop={10}>
                    <box class="stats" homogeneous visible={showSensors.get}>
                        <Stat icon="memory" label="CPU" value={sensors((s) => fmtTemp(s.cpu))} />
                        {hasGpuSensor && (
                            <Stat icon="developer_board" label="GPU" value={sensors((s) => fmtTemp(s.gpu))} />
                        )}
                        {Array.from({ length: fanCount }, (_, i) => (
                            <Stat icon="mode_fan" label={`Fan ${i + 1}`} value={sensors((s) => fmtRpm(s.fans[i] ?? 0))} />
                        ))}
                    </box>

                    {profileOptions.length > 1 && (
                        <box orientation={Gtk.Orientation.VERTICAL} spacing={6}>
                            <label class="section-label" label="Power profile" halign={Gtk.Align.START} />
                            <Segmented
                                options={profileOptions}
                                value={powerProfile((p) => p as PowerProfile)}
                                onSelect={(id) =>
                                    setPowerProfile(id).then((ok) => {
                                        if (!ok) flash("Your system didn't allow this power profile. You can find help in docs/troubleshooting.md.")
                                    })
                                }
                            />
                        </box>
                    )}

                    <label class="section-label" label="Mode" halign={Gtk.Align.START} />
                    <Segmented<Preset>
                        options={[
                            { id: "none", label: "Normal", icon: "tune" },
                            { id: "gaming", label: "Gaming", icon: "sports_esports" },
                            ...(batteryPresent.peek()
                                ? [{ id: "saver" as const, label: "Battery", icon: "energy_savings_leaf" }]
                                : []),
                        ]}
                        value={preset}
                        onSelect={applyPreset}
                    />

                    <box
                        orientation={Gtk.Orientation.VERTICAL}
                        spacing={6}
                        visible={createComputed(() => showFans() && (hasCoolerControl || hasFanControl()))}
                    >
                        <label class="section-label" label="Fans" halign={Gtk.Align.START} />
                        {hasCoolerControl ? (
                            <button class="pill-button" onClicked={() => (closePopup("sidebar"), openCoolerControl())}>
                                <label label="Set speeds in CoolerControl" />
                            </button>
                        ) : (
                            <Segmented
                                options={[
                                    { id: "auto", label: "Auto", icon: "auto_mode" },
                                    { id: "max", label: "Max", icon: "mode_fan" },
                                ]}
                                value={fanMode}
                                onSelect={(m) => {
                                    if (!setFan(m)) flash("Your fan mode didn't change. You can find help in docs/troubleshooting.md.")
                                }}
                            />
                        )}
                    </box>

                    <box
                        orientation={Gtk.Orientation.VERTICAL}
                        spacing={6}
                        visible={createComputed(() => showGpu() && canSwitchGpu())}
                    >
                        <label class="section-label" label="GPU mode (needs a restart)" halign={Gtk.Align.START} />
                        <Segmented<GpuMode>
                            options={[
                                { id: "integrated", label: "Integrated", icon: "battery_saver" },
                                { id: "hybrid", label: "Hybrid", icon: "join" },
                                { id: "nvidia", label: "NVIDIA", icon: "rocket_launch" },
                            ]}
                            value={createComputed(() => gpuPending() || gpuMode())}
                            onSelect={(m) => switchGpuMode(m)}
                        />
                    </box>
                    <With value={gpuPending}>
                        {(pending: string) =>
                            pending !== "" && (
                                <box class="notice" spacing={8}>
                                    <Icon name="restart_alt" size={18} />
                                    <label label={`Restart your PC to use ${pending}.`} hexpand halign={Gtk.Align.START} wrap />
                                </box>
                            )
                        }
                    </With>
                    <label class="notice" label={notice} visible={notice((n) => n !== "")} wrap xalign={0} />
                </box>
            </revealer>
        </box>
    )
}
