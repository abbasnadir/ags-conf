import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState, With } from "gnim"
import { Icon } from "../../lib/icons"
import { settings } from "../../lib/settings"
import { Segmented } from "./common"
import { batteryPresent } from "../../services/status"
import { preset, applyPreset, Preset } from "../../services/system"
import {
    fanMode,
    setFan,
    fanWritable,
    hasFanControl,
    fanCount,
    hasGpuSensor,
    canSwitchGpu,
    modelName,
    sensors,
    powerProfile,
    PowerProfile,
    platformChoices,
    platformWritable,
    setPlatformProfileDirect,
    setPowerProfile,
    gpuMode,
    gpuPending,
    switchGpuMode,
    GpuMode,
} from "../../services/laptop"

const [expanded, setExpanded] = createState(false)
export { setExpanded as setLaptopExpanded }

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

export default function LaptopCard() {
    const { showCard, showSensors, showFans, showGpu } = settings.hardware
    const [notice, setNotice] = createState("")
    const flash = (msg: string) => {
        setNotice(msg)
        setTimeout(() => setNotice(""), 6000)
    }

    const profileOptions = [
        ...(platformChoices.includes("cool") ? [{ id: "cool", label: "Cool", icon: "ac_unit" }] : []),
        { id: "power-saver", label: "Saver", icon: "eco" },
        { id: "balanced", label: "Balanced", icon: "balance" },
        { id: "performance", label: "Perf", icon: "bolt" },
    ]

    const fmtTemp = (t: number | null) => (t === null ? "sleeping" : t > 0 ? `${Math.round(t)}°C` : "—")
    const fmtRpm = (r: number) => (r > 0 ? `${r}` : "0")

    const summary = createComputed(() => {
        const s = sensors()
        const p = powerProfile()
        const name = profileOptions.find((o) => o.id === p)?.label ?? p
        return [name, `CPU ${fmtTemp(s.cpu)}`, fanCount ? `${fmtRpm(s.fans[0])} rpm` : ""].filter(Boolean).join(" · ")
    })

    return (
        <box class="card laptop-card" orientation={Gtk.Orientation.VERTICAL} spacing={10} visible={showCard.get}>
            <button class="card-header" onClicked={() => setExpanded(!expanded.peek())}>
                <box spacing={10}>
                    <Icon name="laptop_chromebook" size={20} class="accent" />
                    <box orientation={Gtk.Orientation.VERTICAL} hexpand>
                        <label class="card-title" label={modelName((n) => `${n} controls`)} halign={Gtk.Align.START} />
                        <label class="card-subtitle" label={summary} halign={Gtk.Align.START} ellipsize={3} />
                    </box>
                    <Icon name={expanded((e) => (e ? "expand_less" : "expand_more"))} size={20} />
                </box>
            </button>

            <revealer revealChild={expanded} transitionType={Gtk.RevealerTransitionType.SLIDE_DOWN}>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={10}>
                    <box class="stats" homogeneous visible={showSensors.get}>
                        <Stat icon="memory" label="CPU" value={sensors((s) => fmtTemp(s.cpu))} />
                        {hasGpuSensor && (
                            <Stat icon="developer_board" label="GPU" value={sensors((s) => fmtTemp(s.gpu))} />
                        )}
                        {Array.from({ length: fanCount }, (_, i) => (
                            <Stat icon="mode_fan" label={`Fan ${i + 1}`} value={sensors((s) => fmtRpm(s.fans[i] ?? 0))} />
                        ))}
                    </box>

                    <label class="section-label" label="Power profile" halign={Gtk.Align.START} />
                    <Segmented
                        options={profileOptions}
                        value={powerProfile}
                        onSelect={(id) => {
                            if (id === "cool") {
                                if (!setPlatformProfileDirect("cool")) flash("Needs the udev rule (see README)")
                                return
                            }
                            setPowerProfile(id as PowerProfile).then((ok) => {
                                if (!ok) flash("The system refused to switch the power profile")
                            })
                        }}
                    />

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
                        visible={createComputed(() => showFans() && hasFanControl())}
                    >
                        <label class="section-label" label="Fans" halign={Gtk.Align.START} />
                        <Segmented
                            options={[
                                { id: "auto", label: "Auto", icon: "auto_mode" },
                                { id: "max", label: "Max", icon: "mode_fan" },
                            ]}
                            value={fanMode}
                            onSelect={(m) => {
                                if (!fanWritable() || !setFan(m)) flash("Fan control needs the udev rule (see README)")
                            }}
                        />
                    </box>

                    <box
                        orientation={Gtk.Orientation.VERTICAL}
                        spacing={6}
                        visible={createComputed(() => showGpu() && canSwitchGpu())}
                    >
                        <label class="section-label" label="GPU mode (reboot required)" halign={Gtk.Align.START} />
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
                                    <label label={`Switched to ${pending}. Reboot to apply.`} hexpand halign={Gtk.Align.START} wrap />
                                </box>
                            )
                        }
                    </With>
                    <label class="notice" label={notice} visible={notice((n) => n !== "")} wrap xalign={0} />
                    {!platformWritable() && platformChoices.includes("cool") && (
                        <label
                            class="hint"
                            wrap
                            xalign={0}
                            label="Tip: install system/90-ags-hp-controls.rules to unlock Cool mode and fan control."
                        />
                    )}
                </box>
            </revealer>
        </box>
    )
}
