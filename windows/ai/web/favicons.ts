// Icons of the websites.
import GLib from "gi://GLib"
import Soup from "gi://Soup?version=3.0"
import Gio from "gi://Gio"
import { createState } from "gnim"
import { CACHE_DIR, config, domainOf } from "./config"

const FAVICON_DIR = `${CACHE_DIR}/favicons`

const faviconPath = (url: string) => `${FAVICON_DIR}/${domainOf(url)}.png`

/** The icons come from Google, which has none for sites in your own network and shouldn't hear about them. */
const isPublic = (domain: string) => /\.[a-z][a-z\d-]+(:\d+)?$/i.test(domain) && !/\.(local|localhost|lan|home|internal|intranet|arpa)(:\d+)?$/i.test(domain)

const [favicons, setFavicons] = createState<Record<string, string>>(
    Object.fromEntries(
        config.providers
            .map((p) => [domainOf(p.url), faviconPath(p.url)] as const)
            .filter(([, path]) => GLib.file_test(path, GLib.FileTest.EXISTS)),
    ),
)
export { favicons }

let soup: Soup.Session | null = null
const inflight = new Set<string>()

export function fetchFavicon(url: string) {
    const domain = domainOf(url)
    if (!domain || !isPublic(domain) || inflight.has(domain) || favicons.peek()[domain]) return
    const path = faviconPath(url)
    if (GLib.file_test(path, GLib.FileTest.EXISTS)) {
        setFavicons({ ...favicons.peek(), [domain]: path })
        return
    }
    const msg = Soup.Message.new("GET", `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`)
    if (!msg) return
    inflight.add(domain)
    soup ??= new Soup.Session({ timeout: 20 })
    soup.send_and_read_async(msg, GLib.PRIORITY_LOW, null, (s, res) => {
        try {
            const bytes = s!.send_and_read_finish(res)
            if (msg.status_code !== 200 || !bytes || bytes.get_size() === 0) throw new Error(`HTTP ${msg.status_code}`)
            GLib.mkdir_with_parents(FAVICON_DIR, 0o755)
            Gio.File.new_for_path(path).replace_contents_bytes_async(
                bytes,
                null,
                false,
                Gio.FileCreateFlags.NONE,
                null,
                (file, r) => {
                    inflight.delete(domain)
                    try {
                        file!.replace_contents_finish(r)
                        setFavicons({ ...favicons.peek(), [domain]: path })
                    } catch (e) {
                        console.error(`ai web: could not cache favicon for ${domain}:`, e)
                    }
                },
            )
        } catch (e) {
            inflight.delete(domain)
            console.warn(`ai web: favicon for ${domain} unavailable:`, e)
        }
    })
}

export function deleteFavicon(url: string) {
    const domain = domainOf(url)
    if (config.providers.some((p) => domainOf(p.url) === domain)) return
    const { [domain]: _gone, ...rest } = favicons.peek()
    setFavicons(rest)
    Gio.File.new_for_path(faviconPath(url)).delete_async(GLib.PRIORITY_LOW, null, (f, res) => {
        try {
            f!.delete_finish(res)
        } catch {
            // never cached
        }
    })
}
