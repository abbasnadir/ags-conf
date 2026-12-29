// What the lock screen and the login screen both have at the bottom.
import { Gtk } from "ags/gtk4"
import { Accessor, createComputed, createState, onCleanup } from "gnim"
import { batteryIcon, batteryPercent, batteryPresent } from "../../shared/services/devices/battery"
import { btIcon } from "../../shared/services/devices/bluetooth"
import { networkIcon } from "../../shared/services/devices/network"
import { powerAction } from "../../shared/services/power/actions"
import { settings } from "../../shared/settings/options"
import { Icon } from "../../shared/ui/Icon"

const { lock } = settings

type State = "" | "sure" | "busy" | "failed"

/** Says what a button does or waits for. It has a line of its own, so that no button moves when a text comes or goes. */
function createCaption() {
    const [notes, setNotes] = createState<{ from: object; text: string }[]>([])
    const [text, setText] = createState("")
    const tell = (from: object, note: string) => {
        setNotes((list) => [...list.filter((n) => n.from !== from), ...(note ? [{ from, text: note }] : [])])
        const last = notes.peek().at(-1)
        // The old text stays while it fades out.
        if (last) setText(last.text)
    }
    const label = () => (
        <label class={notes((n) => `lock-caption ${n.length ? "shown" : ""}`)} label={text} halign={Gtk.Align.END} />
    )
    return { tell, label }
}
type Tell = ReturnType<typeof createCaption>["tell"]

/**
 * Always has the same size, and only what is drawn in it moves. `sure` is for what closes your apps, and asks to click
 * again. `run` resolves to whether it worked. Without `tell` the name is on the button itself.
 */
export function ActionButton({ icon, label, busy, sure, active, tell, run }: {
    icon: string
    label: string
    busy?: string
    sure?: string
    active?: Accessor<boolean>
    tell?: Tell
    run: () => Promise<boolean> | void
}) {
    const [state, setState] = createState<State>("")
    const [hover, setHover] = createState(false)
    let timer: ReturnType<typeof setTimeout> | null = null
    const change = (next: State, ms = 0) => {
        if (timer) clearTimeout(timer)
        timer = ms ? setTimeout(() => ((timer = null), setState("")), ms) : null
        setState(next)
    }
    onCleanup(() => timer && clearTimeout(timer))

    const click = async () => {
        if (state.peek() === "busy") return
        if (sure && state.peek() !== "sure") return change("sure", 4000)
        const result = run()
        if (!result) return change("")
        change("busy")
        if (await result) change("")
        else change("failed", 4000)
    }
    const text = state((s) => ({ "": label, sure: sure!, busy: busy ?? label, failed: "That didn't work" })[s])
    if (tell) {
        const from = {}
        const note = createComputed(() => (hover() || state() !== "" ? text() : ""))
        onCleanup(note.subscribe(() => tell(from, note.peek())))
    }
    return (
        <button
            class={createComputed(() => `lock-power ${tell ? "" : "wide"} ${state()} ${active?.() ? "on" : ""}`)}
            hexpand={!tell}
            // Or Enter after the password would click it again.
            focusOnClick={false}
            onClicked={click}
            $={(self) => {
                const motion = new Gtk.EventControllerMotion()
                motion.connect("enter", () => setHover(true))
                motion.connect("leave", () => {
                    setHover(false)
                    if (state.peek() === "sure") change("")
                })
                self.add_controller(motion)
            }}
        >
            <box class="lock-face">
                <Icon name={state((s) => (s === "busy" ? "hourglass_top" : icon))} size={20} />
                {!tell && <label label={text} />}
            </box>
        </button>
    )
}

function PowerButtons({ tell }: { tell: Tell }) {
    return (
        <box spacing={8} visible={lock.power.get}>
            <ActionButton tell={tell} icon="bedtime" label="Sleep" busy="Going to sleep" run={() => powerAction("sleep")} />
            <ActionButton
                tell={tell}
                icon="restart_alt"
                label="Restart"
                sure="Click again to restart"
                busy="Restarting"
                run={() => powerAction("reboot")}
            />
            <ActionButton
                tell={tell}
                icon="power_settings_new"
                label="Shut down"
                sure="Click again to shut down"
                busy="Shutting down"
                run={() => powerAction("poweroff")}
            />
        </box>
    )
}

/** Status on the left, `center`, and on the right `buttons` and the power buttons. */
export function BottomRow({ center, buttons }: { center?: JSX.Element | false; buttons?: (tell: Tell) => JSX.Element }) {
    const caption = createCaption()
    return (
        <box orientation={Gtk.Orientation.VERTICAL}>
            {caption.label()}
            <centerbox>
                <box $type="start">
                    <Status />
                </box>
                <box $type="center">{center || <box />}</box>
                <box $type="end" spacing={8} valign={Gtk.Align.CENTER}>
                    {buttons ? buttons(caption.tell) : <box />}
                    <PowerButtons tell={caption.tell} />
                </box>
            </centerbox>
        </box>
    )
}

function Status() {
    return (
        <box spacing={14} class="lock-status" visible={lock.status.get} valign={Gtk.Align.CENTER}>
            <box spacing={4} visible={batteryPresent}>
                <Icon name={batteryIcon} size={18} />
                <label label={batteryPercent((p) => `${Math.round(p * 100)}%`)} />
            </box>
            <Icon name={networkIcon} size={18} />
            <Icon name={btIcon} size={18} />
        </box>
    )
}
