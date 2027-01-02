// CSS to learn from: that of the ready-made themes, and small examples, each with a small picture of what it looks like in the colors that are used now. It moves under the mouse.
import { Gdk, Gtk } from "ags/gtk4"
import Gsk from "gi://Gsk"
import Graphene from "gi://Graphene"
import { Accessor, createState, onCleanup } from "gnim"
import { stylesOf } from "../../../../shared/services/look/css/custom-css"
import { READY_THEMES } from "../../../../shared/services/look/themes/ready-themes"
import { giveLive, liveValueNow, liveVar, usedIn } from "../../../../shared/services/look/css/live-values"
import { cssVars, fillVars } from "../../../../shared/services/look/css/stylesheet"
import { Dial } from "../../../../shared/ui/Dial"
import { Icon } from "../../../../shared/ui/Icon"
import { goBack, goOn } from "../../nav"
import { Block, LinkRow, Page, Section } from "../../rows/layout"
import { offerExample } from "../theme/own-themes"
import { Example, EXAMPLES } from "./example-list"
import { StyleRow } from "./StyleRow"

const WIDTH = 270
const HEIGHT = 180
const BARS = { width: 240, height: 112 }
const CLOCK = { width: 304, height: 304 }
const none = () => {}
/** For values that say nothing at the moment, such as those of the battery on a PC without one */
const SAMPLES: Record<string, string> = { battery: "80", song: "60", cpu: "35", memory: "60" }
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

function Picture({ example, name, moves }: { example: Example; name: string; moves: Accessor<boolean> }) {
    const provider = new Gtk.CssProvider()
    const [uses, setUses] = createState<string[]>([])
    const load = () => {
        const all = onlyIn(example.css, name)
        const isMoving = moves.peek()
        const filled = fillVars(isMoving ? all : all.replace(/\banimation\s*:[^;}]*;/g, "animation: none;"), none, (value) => SAMPLES[value] ?? (isMoving ? liveVar(value) : liveValueNow(value)))
        setUses([...usedIn(filled)])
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
        const forget = [cssVars, moves].map((state) => state.subscribe(load))
        // Above your own styles, which can be about the same parts.
        Gtk.StyleContext.add_provider_for_display(display, provider, Gtk.STYLE_PROVIDER_PRIORITY_USER + 900)
        stop = () => {
            forget.forEach((f) => f())
            Gtk.StyleContext.remove_provider_for_display(display, provider)
            setUses([])
        }
    }
    onCleanup(hide)

    const { width, height } = example.isClock ? CLOCK : BARS
    const scale = Math.min((WIDTH - 24) / width, (HEIGHT - 20) / height, 1)
    const child = example.isClock ? Dial({ time: "10:08" }) : SmallBar()
    giveLive(child, uses)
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

function ExampleButton({ example, name }: { example: Example; name: string }) {
    const [moves, setMoves] = createState(false)
    return (
        <button class="css-example" onClicked={() => offerExample(example.title, example.css)}>
            <Gtk.EventControllerMotion onEnter={() => setMoves(true)} onLeave={() => setMoves(false)} />
            <box orientation={Gtk.Orientation.VERTICAL}>
                <Picture example={example} name={name} moves={moves} />
                <label class="settings-title" label={example.title} xalign={0} />
                <label class="hint" label={example.text} xalign={0} wrap widthChars={10} maxWidthChars={10} />
            </box>
        </button>
    )
}

function Examples() {
    const rows = EXAMPLES.flatMap((_, i) => (i % 2 ? [] : [EXAMPLES.slice(i, i + 2)]))
    return (
        <Block>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                {rows.map((row) => (
                    <box spacing={12} homogeneous>
                        {row.map((example) => (
                            <ExampleButton example={example} name={`css-example-${EXAMPLES.indexOf(example)}`} />
                        ))}
                    </box>
                ))}
            </box>
        </Block>
    )
}

export const ExamplesRow = () => <LinkRow title="Examples" hint="Finished CSS that you can read and copy" icon="school" onClicked={() => goOn("theme/examples")} />

export function ExamplesScreen() {
    return (
        <Page title="Examples" onBack={goBack}>
            <Section title="Ready-made themes" hint="You can copy this CSS to another theme, or only the parts that you like.">
                {READY_THEMES.filter((t) => t.style).flatMap((t) => stylesOf(t.style).map((id) => <StyleRow id={id} />))}
            </Section>
            <Section title="Small examples" hint="You can click an example to add it to a theme.">
                <Examples />
            </Section>
        </Page>
    )
}
