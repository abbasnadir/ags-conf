// The examples, each with a small live picture of what it looks like in the colors that are used now.
import { Gdk, Gtk } from "ags/gtk4"
import Gsk from "gi://Gsk"
import Graphene from "gi://Graphene"
import { onCleanup } from "gnim"
import { readWidgets, StyleWidget as Definition } from "../../../../shared/lib/css-widgets"
import { addStyle } from "../../../../shared/services/look/custom-css"
import { liveVar, usedIn, useLive } from "../../../../shared/services/look/live-values"
import { cssVars, fillVars } from "../../../../shared/services/look/stylesheet"
import { Icon } from "../../../../shared/ui/Icon"
import { StyleWidget } from "../../../../shared/ui/StyleWidget"
import { tell } from "../../feedback"
import { Block } from "../../rows/layout"
import { Example, EXAMPLES } from "./example-list"

const WIDTH = 270
const HEIGHT = 180
const BARS = { width: 240, height: 112 }
const none = () => {}
/** For values that say nothing at the moment, such as those of the battery on a PC without one */
const SAMPLES: Record<string, string> = { battery: "80", song: "60" }

/** What the bar has, for styles that change it */
function SmallBar() {
    const pill = (name: string, cls: string, child: JSX.Element) => (
        <box name={`item-${name}`} valign={Gtk.Align.CENTER}>
            <box class={`bar-group ${cls}`}>{child}</box>
        </box>
    )
    const bar = (start: JSX.Element, end: JSX.Element) => (
        <centerbox class="bar top full" widthRequest={BARS.width} heightRequest={44}>
            <box $type="start">{start}</box>
            <box $type="end">{end}</box>
        </centerbox>
    )
    return (
        <box orientation={Gtk.Orientation.VERTICAL} spacing={BARS.height - 88}>
            {bar(
                pill(
                    "workspaces",
                    "workspaces",
                    <box>
                        {["active", "occupied", "empty"].map((state) => (
                            <box class={`workspace ${state}`}>
                                <box class="workspace-dot" valign={Gtk.Align.CENTER} />
                            </box>
                        ))}
                    </box>,
                ),
                <box name="item-clock" class="bar-group clock" valign={Gtk.Align.CENTER}>
                    <label class="clock-time" label="10:08" />
                </box>,
            )}
            {bar(
                pill("media", "media-mini", <label class="media-mini-title" label="Your song" marginStart={8} />),
                pill(
                    "status",
                    "indicators",
                    <box spacing={10}>
                        <box class="indicator">
                            <Icon name="wifi" size={18} />
                        </box>
                        <box class="battery-indicator" spacing={3}>
                            <Icon name="battery_5_bar" size={18} />
                            <label label="80%" />
                        </box>
                    </box>,
                ),
            )}
        </box>
    ) as Gtk.Widget
}

/** Puts a name before every selector, so that a rule only changes what is in the picture. */
const onlyIn = (css: string, name: string) =>
    css.replace(/\/\*[^]*?\*\//g, "").replace(/([^{}]+)\{/g, (all, selector: string) =>
        /^\s*(@|to\b|from\b|\d)/.test(selector) ? all : `${selector.split(",").map((s) => `\n#${name} ${s.trim()}`).join(",")} {`,
    )

/** Nothing plays most of the time, and the picture should still show it. */
const withSong = (widget: Definition): Definition => ({
    ...widget,
    parts: widget.parts.map((p) => ({ ...p, text: p.text?.replace("[title]", "Your song").replace("[artist]", "Your artist") ?? null })),
})

function Picture({ example, name }: { example: Example; name: string }) {
    const { css, widgets } = readWidgets(example.css, none)
    const provider = new Gtk.CssProvider()
    const load = () => {
        // The distance to the edge of the screen has no place here.
        const own = widgets.map((w) => `#${name} #${w.name} { margin: 0; }`).join("\n")
        const filled = fillVars(`${onlyIn(css, name)}\n${own}`, none, (value) => SAMPLES[value] ?? liveVar(value))
        useLive(name, usedIn(filled))
        provider.load_from_string(filled)
    }
    const display = Gdk.Display.get_default()!
    let stop: (() => void) | null = null
    const hide = () => {
        stop?.()
        stop = null
    }
    const show = () => {
        hide()
        load()
        const forget = cssVars.subscribe(load)
        // Above your own styles, which can be about the same parts.
        Gtk.StyleContext.add_provider_for_display(display, provider, Gtk.STYLE_PROVIDER_PRIORITY_USER + 900)
        stop = () => {
            forget()
            Gtk.StyleContext.remove_provider_for_display(display, provider)
            useLive(name, new Set())
        }
    }
    onCleanup(hide)

    const [widget] = widgets
    const { width, height } = widget ?? BARS
    const scale = Math.min((WIDTH - 24) / width, (HEIGHT - 20) / height, 1)
    const child = widget ? StyleWidget({ widget: withSong(widget), where: `${widget.on[0]} has-song playing has-battery` }) : SmallBar()
    return (
        <box name={name} class="css-example-picture" overflow={Gtk.Overflow.HIDDEN} canTarget={false} onMap={show} onUnmap={hide}>
            <Gtk.Fixed
                hexpand
                halign={Gtk.Align.CENTER}
                widthRequest={WIDTH}
                heightRequest={HEIGHT}
                $={(self) => {
                    self.put(child, 0, 0)
                    const corner = new Graphene.Point({ x: (WIDTH - width * scale) / 2, y: (HEIGHT - height * scale) / 2 })
                    self.set_child_transform(child, new Gsk.Transform().translate(corner)!.scale(scale, scale))
                }}
            />
        </box>
    )
}

export function Examples() {
    const add = ({ title, css }: Example) => {
        addStyle(title, css)
        tell(`“${title}” is one of your styles now`)
    }
    const rows = EXAMPLES.flatMap((_, i) => (i % 2 ? [] : [EXAMPLES.slice(i, i + 2)]))
    return (
        <Block>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                {rows.map((row) => (
                    <box spacing={12} homogeneous>
                        {row.map((example) => (
                            <button class="css-example" onClicked={() => add(example)}>
                                <box orientation={Gtk.Orientation.VERTICAL}>
                                    <Picture example={example} name={`css-example-${EXAMPLES.indexOf(example)}`} />
                                    <label class="settings-title" label={example.title} xalign={0} />
                                    <label class="hint" label={example.text} xalign={0} wrap widthChars={10} maxWidthChars={10} />
                                </box>
                            </button>
                        ))}
                    </box>
                ))}
            </box>
        </Block>
    )
}
