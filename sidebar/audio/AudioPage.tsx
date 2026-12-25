// Sound page: speakers, microphones and the volume of each app.
import { Gtk } from "ags/gtk4"
import AstalWp from "gi://AstalWp"
import { createBinding, For } from "gnim"
import { findIcon, gicon } from "../../shared/lib/app-icons"
import { clamp } from "../../shared/lib/util"
import { audio, volumeIcon } from "../../shared/services/devices/audio"
import { Icon } from "../../shared/ui/Icon"
import { PageHeader } from "../PageHeader"

function SectionLabel({ label }: { label: string }) {
    return <label class="section-label" label={label} halign={Gtk.Align.START} />
}

function EndpointRow({ ep }: { ep: AstalWp.Endpoint }) {
    const isDefault = createBinding(ep, "isDefault")
    return (
        <button class={isDefault((d) => `list-item endpoint ${d ? "active" : ""}`)} onClicked={() => ep.set_is_default(true)}>
            <box spacing={12}>
                <Icon name={isDefault((d) => (d ? "radio_button_checked" : "radio_button_unchecked"))} size={18} />
                <label class="list-title" label={createBinding(ep, "description")((d) => d ?? ep.name ?? "Device")} hexpand halign={Gtk.Align.START} ellipsize={3} />
            </box>
        </button>
    )
}

function StreamRow({ stream }: { stream: AstalWp.Stream }) {
    const icon = findIcon(stream.icon)
    return (
        <box class="list-item stream" orientation={Gtk.Orientation.VERTICAL} spacing={2}>
            <box spacing={10}>
                {icon ? (
                    <image gicon={gicon(icon)} pixelSize={18} />
                ) : (
                    <Icon name="music_note" size={18} />
                )}
                <label class="list-title" label={createBinding(stream, "description")((d) => d ?? stream.name ?? "App")} hexpand halign={Gtk.Align.START} ellipsize={3} />
            </box>
            <box spacing={6}>
                <button class="icon-button small" onClicked={() => (stream.mute = !stream.mute)}>
                    <Icon
                        name={createBinding(stream, "mute")((m) => volumeIcon(stream.volume, m))}
                        size={16}
                    />
                </button>
                <slider
                    hexpand
                    min={0}
                    max={1.5}
                    value={createBinding(stream, "volume")}
                    onChangeValue={(_s, _scroll, v) => stream.set_volume(clamp(v, 0, 1.5))}
                />
                <label class="slider-value" widthChars={4} label={createBinding(stream, "volume")((v) => `${Math.round(v * 100)}%`)} />
            </box>
        </box>
    )
}

export default function AudioPage({ onBack }: { onBack: () => void }) {
    return (
        <box class="sidebar-page" orientation={Gtk.Orientation.VERTICAL} spacing={8}>
            <PageHeader title="Sound" onBack={onBack} />
            <scrolledwindow vexpand hscrollbarPolicy={Gtk.PolicyType.NEVER}>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                    <SectionLabel label="Output" />
                    <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                        <For each={createBinding(audio, "speakers")((s) => s ?? [])}>
                            {(ep: AstalWp.Endpoint) => <EndpointRow ep={ep} />}
                        </For>
                    </box>
                    <SectionLabel label="Input" />
                    <box orientation={Gtk.Orientation.VERTICAL} spacing={4}>
                        <For each={createBinding(audio, "microphones")((s) => s ?? [])}>
                            {(ep: AstalWp.Endpoint) => <EndpointRow ep={ep} />}
                        </For>
                    </box>
                    <SectionLabel label="Apps" />
                    <label
                        class="dim empty-label"
                        label="Nothing is playing"
                        visible={createBinding(audio, "streams")((s) => !s || s.length === 0)}
                    />
                    <For each={createBinding(audio, "streams")((s) => s ?? [])}>{(s: AstalWp.Stream) => <StreamRow stream={s} />}</For>
                </box>
            </scrolledwindow>
        </box>
    )
}
