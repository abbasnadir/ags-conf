// Saved chatbots and logins of the Web tab.
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { privateDir } from "../../../shared/lib/util"

// Same paths/format as the old AIChat widget (main branch) so logins and providers survive.
export const DATA_DIR = `${GLib.get_user_data_dir()}/ags-ai-chat`
export const CACHE_DIR = `${GLib.get_user_cache_dir()}/ags-ai-chat`
const CONFIG_PATH = `${DATA_DIR}/config.json`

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

interface WebConfig {
    providers: WebProvider[]
    lastSelected: string
    windowWidth: number
    windowHeight: number
    [key: string]: unknown
}

function loadConfig(): WebConfig {
    const config: WebConfig = {
        providers: DEFAULT_PROVIDERS,
        lastSelected: "https://chatgpt.com",
        windowWidth: 450,
        windowHeight: 550,
    }
    try {
        const [ok, contents] = GLib.file_get_contents(CONFIG_PATH)
        if (ok) {
            const data = JSON.parse(new TextDecoder().decode(contents))
            Object.assign(config, data)
            if (!Array.isArray(config.providers)) config.providers = DEFAULT_PROVIDERS
        }
    } catch {
        // first run: defaults are written on the first change
    }
    return config
}

// Logins are in here.
privateDir(DATA_DIR)
privateDir(CACHE_DIR)

export const config = loadConfig()

export function saveConfig() {
    try {
        const bytes = new TextEncoder().encode(JSON.stringify(config, null, 2))
        Gio.File.new_for_path(CONFIG_PATH).replace_contents_bytes_async(
            new GLib.Bytes(bytes),
            null,
            false,
            Gio.FileCreateFlags.NONE,
            null,
            (file, res) => {
                try {
                    file!.replace_contents_finish(res)
                } catch (e) {
                    console.error("ai web: failed to save config:", e)
                }
            },
        )
    } catch (e) {
        console.error("ai web: failed to save config:", e)
    }
}

export function normalizeUrl(value: string) {
    const url = value.trim()
    if (!url) return null
    if (/^[a-z][a-z\d+.-]*:\/\//i.test(url)) return /^https?:/i.test(url) ? url : null
    return `https://${url}`
}

export const domainOf = (url: string) => url.replace(/^[a-z][a-z\d+.-]*:\/\//i, "").replace(/[/?#].*$/, "")
