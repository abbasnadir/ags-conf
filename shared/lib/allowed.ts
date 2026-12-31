// What you allowed, in ~/.local/state/ags-shell/allowed.json. It is kept apart from ~/.config/ags-shell, because people
// copy that folder from others, and nobody else may answer for you.
import GLib from "gi://GLib"
import { createState } from "gnim"
import { Check, flag, id, keys, line, listOf, mapOf, matching, shape, text } from "./check"
import { readOwn, writeOwn } from "./own-file"
import { CACHE_DIR, exists, STATE_DIR } from "./util"

const NAME = "allowed.json"

type Allowed = {
    /** Your values of the options in shared/settings/ask.ts. Missing until settings were read for the first time */
    settings?: Record<string, unknown>
    /** Link in ~/.config/ags-shell -> where it leads. The folder itself is "" */
    links?: Record<string, string>
    /** AI service -> the server that gets your chats and its API key */
    servers?: Record<string, string>
    /** Websites that the Web tab may open */
    sites?: string[]
    /** Whether you share your shortcuts, and those in the shared file that you know: written by this PC, or answered */
    shortcuts?: { on: boolean; keys: Record<string, string> }
    /** Theme in ~/.config/ags-shell/themes -> the checksum of its files, and whether its commands are fine too. See theme-folders.ts */
    themes?: Record<string, AllowedTheme>
}
export type AllowedTheme = { sum: string; commands: boolean }

/** Checked by its option when it is used */
const anything: Check<any> = (v) => v ?? undefined
const address = matching(/^https?:\/\/[^\s/]+$/)
const check = shape<Allowed>({
    settings: mapOf(id, anything),
    links: mapOf(line, text),
    servers: mapOf(id, address),
    sites: listOf(address),
    shortcuts: shape<NonNullable<Allowed["shortcuts"]>>({ on: flag, keys: mapOf(id, keys) }, ["on", "keys"]),
    themes: mapOf(line, shape<AllowedTheme>({ sum: matching(/^[0-9a-f]{64}$/), commands: flag }, ["sum", "commands"])),
})

const isFirst = !exists(`${STATE_DIR}/${NAME}`)

const [allowed, setAllowed] = createState<Allowed>(readOwn(NAME, check) ?? {})
export { allowed }

export function allow(change: Allowed) {
    setAllowed({ ...allowed.peek(), ...change })
    writeOwn(NAME, allowed.peek())
}

/** The login screen uses settings that belong to somebody else, see system/login/start.sh. */
export const IS_LOGIN = !!GLib.getenv("AGS_LOGIN_RUN")

/**
 * The first start after an older version, which had no such file. It already used what is in ~/.config/ags-shell on this
 * PC, so the settings, chats and tasks in there are yours.
 */
export const isUpdate = isFirst && (IS_LOGIN || exists(`${CACHE_DIR}/palette.json`))
if (!isUpdate && !allowed.peek().settings) allow({ settings: {} })
