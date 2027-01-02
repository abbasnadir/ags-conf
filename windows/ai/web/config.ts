// Chatbots and logins of the Web tab. They are yours and not settings, so they are in ~/.local/state/ags-shell.
//
// A page that looks like ChatGPT could be a fake one that wants your password, so no site is opened before you allowed it.
import GLib from "gi://GLib"
import { allow, allowed } from "../../../shared/lib/files/allowed"
import { Check, line, listOf, shape } from "../../../shared/lib/check"
import { readOwn, writeOwn } from "../../../shared/lib/files/own-file"
import { debounce, privateDir, STATE_DIR } from "../../../shared/lib/util"

/** Logins, cookies and what websites save */
export const DATA_DIR = `${STATE_DIR}/web`
export const CACHE_DIR = `${GLib.get_user_cache_dir()}/ags-ai-chat`
const NAME = "web-chats.json"

privateDir(STATE_DIR)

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

privateDir(DATA_DIR)
privateDir(CACHE_DIR)

const saved = readOwn(NAME, checked)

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

export const saveConfig = debounce(200, () => writeOwn(NAME, config))
