// Which server may get your chats and the API key of a service.
//
// The address can come from the settings.json of an older version, which people copy from others. So another server than the
// usual one gets nothing until you allow it in the chat, see shared/lib/allowed.ts.
import Soup from "gi://Soup?version=3.0"
import { allow, allowed } from "../../../lib/allowed"
import { DEFAULT_URLS } from "./providers"

type ServiceWithAddress = keyof typeof DEFAULT_URLS

/**
 * "https://api.openai.com" for any address there, with the port when it isn't the usual one. Null when it isn't a web
 * address. Read the same way as when sending, so that both always mean the same server.
 */
export function serverOf(url: string): string | null {
    const uri = Soup.Message.new("POST", url)?.get_uri()
    const [scheme, host, port] = [uri?.get_scheme()?.toLowerCase(), uri?.get_host()?.toLowerCase(), uri?.get_port() ?? -1]
    if (!host || (scheme !== "https" && scheme !== "http")) return null
    const usual = port <= 0 || port === (scheme === "https" ? 443 : 80)
    return `${scheme}://${host.includes(":") ? `[${host}]` : host}${usual ? "" : `:${port}`}`
}

const hasAddress = (provider: string): provider is ServiceWithAddress => Object.hasOwn(DEFAULT_URLS, provider)

export function isAllowed(provider: string, url: string) {
    if (!hasAddress(provider)) return true
    return serverOf(url) !== null && serverOf(url) === (allowed().servers?.[provider] ?? serverOf(DEFAULT_URLS[provider]))
}

export function allowServer(provider: string, url: string) {
    const name = serverOf(url)
    if (!hasAddress(provider) || !name) return
    // One for each service, because its key belongs to that one.
    allow({ servers: { ...allowed.peek().servers, [provider]: name } })
}
