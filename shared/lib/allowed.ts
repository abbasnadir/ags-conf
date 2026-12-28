// What you allowed, in ~/.local/state/ags-shell/allowed.json. It is kept apart from ~/.config/ags-shell, because people
// copy that folder from others, and nobody else may answer for you.
import GLib from "gi://GLib"
import { createState } from "gnim"
import { Check, id, line, listOf, mapOf, matching, shape, text } from "./check"
import { CACHE_DIR, exists, privateDir, readText, STATE_DIR, writeText } from "./util"

const FILE = `${STATE_DIR}/allowed.json`

type Allowed = {
    /** Your values of the options in shared/settings/ask.ts. Missing until settings were read for the first time */
    settings?: Record<string, unknown>
    /** Link in ~/.config/ags-shell -> where it leads. The folder itself is "" */
    links?: Record<string, string>
    /** AI service -> the server that gets your chats and its API key */
    servers?: Record<string, string>
    /** Websites that the Web tab may open */
    sites?: string[]
}

/** Checked by its option when it is used */
const anything: Check<any> = (v) => v ?? undefined
const address = matching(/^https?:\/\/[^\s/]+$/)
const check = shape<Allowed>({ settings: mapOf(id, anything), links: mapOf(line, text), servers: mapOf(id, address), sites: listOf(address) })

function load(): Allowed {
    try {
        return check(JSON.parse(readText(FILE) ?? "{}")) ?? {}
    } catch {
        return {}
    }
}

const [allowed, setAllowed] = createState(load())
export { allowed }

export function allow(change: Allowed) {
    setAllowed({ ...allowed.peek(), ...change })
    privateDir(STATE_DIR)
    writeText(FILE, JSON.stringify(allowed.peek(), null, 2))
}

/** The login screen uses settings that belong to somebody else, see system/login/start.sh. */
export const IS_LOGIN = !!GLib.getenv("AGS_LOGIN_RUN")

/**
 * The first start after an older version, which had no such file. It already used what is in ~/.config/ags-shell on this
 * PC, so the settings, chats and tasks in there are yours.
 */
export const isUpdate = !allowed.peek().settings && (IS_LOGIN || exists(`${CACHE_DIR}/palette.json`))
if (!isUpdate && !allowed.peek().settings) allow({ settings: {} })
