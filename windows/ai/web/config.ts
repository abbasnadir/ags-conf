// Chatbots and logins of the Web tab. They are yours and not settings, so they are in ~/.local/state/ags-shell.
//
// A page that looks like ChatGPT could be a fake one that wants your password, so no site is opened before you allowed it.
import GLib from "gi://GLib"
import { allow, allowed, isUpdate } from "../../../shared/lib/allowed"
import { Check, line, listOf, shape } from "../../../shared/lib/check"
import { readShared, sharedPath } from "../../../shared/lib/shared-folder"
import { debounce, exists, privateDir, readText, STATE_DIR, writeText } from "../../../shared/lib/util"

/** Logins, cookies and what websites save */
export const DATA_DIR = `${STATE_DIR}/web`
export const CACHE_DIR = `${GLib.get_user_cache_dir()}/ags-ai-chat`
const NAME = "web-chats.json"
const FILE = `${STATE_DIR}/${NAME}`

/** Where older versions kept the logins */
const OLD_DIR = `${GLib.get_user_data_dir()}/ags-ai-chat`
privateDir(STATE_DIR)
if (exists(OLD_DIR) && !exists(DATA_DIR) && GLib.rename(OLD_DIR, DATA_DIR) !== 0) {
    console.error(`the web logins could not be moved from ${OLD_DIR}`)
}
/** The chatbots of the first version */
const OLD_FILE = `${DATA_DIR}/config.json`

export interface WebProvider {
    name: string
    badge: string
    url: string
}

const DEFAULT_PROVIDERS: WebProvider[] = [
    { name: "ChatGPT", badge: "G", url: "https://chatgpt.com" },
    { name: "Gemini", badge: "Ge", url: "https://gemini.google.com/app" },
    { name: "Claude", badge: "C", url: "https://claude.ai/new" },
    { name: "Perplexity", badge: "P", url: "https://www.perplexity.ai" },
]

/**
 * A web address in the only way of writing it that everything reads the same, or null. "https://a.com\@b.com" is another
 * site for WebKit than for GLib, and letters of other alphabets can look like the usual ones.
 */
export function normalizeUrl(value: string): string | null {
    const url = value.trim()
    const parts = (/^[a-z][a-z\d+.-]*:\/\//i.test(url) ? url : `https://${url}`).match(
        /^(https?):\/\/([^\s\\/?#@:[\]]+|\[[\da-f:.]+\])(:\d{1,5})?([/?#][^\s\\\p{Cc}]*)?$/iu,
    )
    if (!parts) return null
    const [, scheme, name, port = "", rest = ""] = parts
    const host = name.startsWith("[") ? name : GLib.hostname_to_ascii(name)
    if (!host || !/^([a-z\d._-]+|\[[\da-f:.]+\])$/i.test(host)) return null
    return `${scheme}://${host}${port}`.toLowerCase() + rest
}

/** "https://claude.ai" for every page there */
export const siteOf = (url: string) => normalizeUrl(url)?.match(/^https?:\/\/[^/?#]+/)?.[0] ?? ""
export const domainOf = (url: string) => siteOf(url).replace(/^https?:\/\//, "")

const address: Check<string> = (v) => (typeof v === "string" && v.length < 2000 ? (normalizeUrl(v) ?? undefined) : undefined)
const providers = listOf(shape<WebProvider>({ name: line, badge: line, url: address }, ["name", "url"]))

type Saved = { providers: WebProvider[]; lastSelected: string }
const checked = shape<Partial<Saved>>({ providers, lastSelected: address })

function parse(text: string | null): Partial<Saved> | undefined {
    try {
        return checked(JSON.parse(text ?? ""))
    } catch {
        return undefined
    }
}

privateDir(DATA_DIR)
privateDir(CACHE_DIR)

const own = parse(readText(FILE))
// Older versions had the list in ~/.config/ags-shell. One from somebody else isn't used.
const old = own ? undefined : ((isUpdate ? parse(readShared(NAME)) : undefined) ?? parse(readText(OLD_FILE)))
const saved = own ?? old

export const config = {
    providers: saved?.providers ?? DEFAULT_PROVIDERS,
    lastSelected: saved?.lastSelected ?? DEFAULT_PROVIDERS[0].url,
}

const usual = DEFAULT_PROVIDERS.map((p) => siteOf(p.url))
const sites = () => [...usual, ...(allowed().sites ?? [])]

export const isSiteAllowed = (url: string) => sites().includes(siteOf(url))

export function allowSite(url: string) {
    if (siteOf(url) && !isSiteAllowed(url)) allow({ sites: [...(allowed.peek().sites ?? []), siteOf(url)] })
}

const write = () => writeText(FILE, JSON.stringify(config, null, 2))
export const saveConfig = debounce(200, write)

if (old && write() && isUpdate) {
    const path = sharedPath(NAME)
    if (path) GLib.unlink(path)
}
