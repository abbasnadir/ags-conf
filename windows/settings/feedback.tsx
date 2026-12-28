// The line at the bottom of the Customize window that says what just happened, for changes that nothing else shows.
import { Gtk } from "ags/gtk4"
import { createState } from "gnim"
import { ellipsize, exists, expandHome, sh } from "../../shared/lib/util"
import { animated } from "../../shared/settings/animations"

const [told, setTold] = createState({ text: "", bad: false })
const [shown, setShown] = createState(false)
let timer: ReturnType<typeof setTimeout> | null = null

/** `bad` is for what didn't work, and stays longer. */
export function tell(text: string, bad = false) {
    if (timer) clearTimeout(timer)
    setTold({ text: ellipsize(text.replace(/\s+/g, " "), 160), bad })
    setShown(true)
    timer = setTimeout(() => ((timer = null), setShown(false)), bad ? 7000 : 3500)
}

/** The program that a command starts when it isn't there, or "". Only looks at the first word, so it can miss some. */
async function missingProgram(command: string) {
    const program = command.trim().match(/^(?:\w+=\S*\s+)*([\w.+~/-]+)(?=\s|;|$)/)?.[1] ?? ""
    if (!program) return ""
    if (program.includes("/")) return exists(expandHome(program)) ? "" : program
    return (await sh(["bash", "-c", 'type -t -- "$1" || true', "bash", program])).trim() ? "" : program
}

/** Also says when the program of a command isn't installed. It is saved anyway. */
export async function tellCommand(command: string, text: string) {
    tell(text)
    const missing = await missingProgram(command)
    if (missing) tell(`${text}. But “${missing}” isn't installed, so it does nothing yet`, true)
}

export function Told(_: { $type?: string }) {
    return (
        <revealer
            halign={Gtk.Align.CENTER}
            valign={Gtk.Align.END}
            canTarget={false}
            transitionType={Gtk.RevealerTransitionType.CROSSFADE}
            transitionDuration={animated(180)}
            revealChild={shown}
        >
            <label class={told((t) => `settings-told ${t.bad ? "bad" : ""}`)} label={told((t) => t.text)} wrap maxWidthChars={70} />
        </revealer>
    )
}
