import GLib from "gi://GLib"
import AstalApps from "gi://AstalApps"
import { hstate, dsp } from "../../lib/hypr"
import { appIcon } from "../../lib/icons"
import { launch, sh } from "../../lib/util"

export interface Result {
    /** themed icon name (apps, windows) */
    icon?: string
    /** Material Symbols glyph, used when there is no themed icon */
    glyph?: string
    title: string
    subtitle?: string
    /** short hint shown on the right, e.g. "Launch" */
    action?: string
    activate: () => void
}

export interface Search {
    sync: Result[]
    /** slower results (qalc, cliphist), placed before or after the sync ones */
    pending?: () => Promise<Result[]>
    pendingFirst?: boolean
}

let apps: AstalApps.Apps | null = null
function getApps() {
    if (!apps) apps = new AstalApps.Apps()
    return apps
}

let clipCache: Promise<string[]> | null = null

/** Called when the overview opens so new apps / clipboard entries show up. */
export function refreshProviders() {
    getApps().reload()
    clipCache = null
}

const q = (s: string) => GLib.shell_quote(s)

function copy(text: string) {
    launch(`wl-copy ${q(text)}`)
}

// ---------------------------------------------------------------------------

function commandResults(cmd: string): Result[] {
    if (!cmd) return []
    return [
        {
            glyph: "terminal",
            title: `Run: ${cmd}`,
            subtitle: "Run in the background",
            action: "Run",
            activate: () => launch(`bash -c ${q(cmd)}`),
        },
        {
            glyph: "open_in_new",
            title: "Run in terminal",
            subtitle: cmd,
            action: "Open",
            activate: () => launch(`kitty -e bash -c ${q(`${cmd}; read`)}`),
        },
    ]
}

const ARITH = /^[\s\d.,+\-*/^%()!]+$/
const UNITS = /^\s*[-+]?\d[\d.,]*\s*[a-zµ°$€£%]+.*\s(to|in|->)\s+\S+/i
const FUNCS = /^\s*(sqrt|cbrt|sin|cos|tan|asin|acos|atan|log|ln|exp|abs|factorial)\s*\(/i

export function looksLikeMath(text: string) {
    const t = text.trim()
    if (!t || !/\d/.test(t)) return FUNCS.test(t)
    if (ARITH.test(t)) return /\d\s*[+\-*/^%!]|[)(]/.test(t)
    return UNITS.test(t) || FUNCS.test(t)
}

async function calcResults(expr: string): Promise<Result[]> {
    const e = expr.trim()
    if (!e) return []
    const out = (await sh(["qalc", "-t", e])).trim().split("\n").pop()?.trim() ?? ""
    if (!out || out === e || /^error/i.test(out)) return []
    return [
        {
            glyph: "calculate",
            title: out,
            subtitle: `${e}  ·  Enter to copy`,
            action: "Copy",
            activate: () => copy(out),
        },
    ]
}

async function clipboardResults(filter: string): Promise<Result[]> {
    clipCache ??= sh(["cliphist", "list"]).then((out) => out.split("\n").filter(Boolean))
    const lines = await clipCache
    const f = filter.trim().toLowerCase()
    const results: Result[] = []
    for (const line of lines) {
        const tab = line.indexOf("\t")
        if (tab < 0) continue
        const id = line.slice(0, tab)
        const preview = line.slice(tab + 1)
        if (!/^\d+$/.test(id)) continue
        if (f && !preview.toLowerCase().includes(f)) continue
        const binary = /^\[\[ binary data/.test(preview)
        results.push({
            glyph: binary ? "image" : "content_paste",
            title: preview.replace(/\s+/g, " ").slice(0, 200),
            action: "Copy",
            activate: () => launch(`bash -c ${q(`cliphist decode ${id} | wl-copy`)}`),
        })
        if (results.length >= 60) break
    }
    return results
}

function windowResults(text: string): Result[] {
    const t = text.toLowerCase()
    return hstate
        .peek()
        .clients.filter((c) => c.title.toLowerCase().includes(t) || c.class.toLowerCase().includes(t))
        .slice(0, 5)
        .map((c) => ({
            icon: appIcon(c.class),
            title: c.title || c.class,
            subtitle: `${c.class} · ${c.workspace.id > 0 ? `Workspace ${c.workspace.id}` : c.workspace.name}`,
            action: "Focus",
            activate: () => dsp.focusWindow(c.address),
        }))
}

function appResults(text: string): Result[] {
    return getApps()
        .fuzzy_query(text)
        .slice(0, 8)
        .map((app) => ({
            icon: app.icon_name || "application-x-executable",
            title: app.name,
            subtitle: app.description || undefined,
            action: "Launch",
            activate: () => app.launch(),
        }))
}

function webResult(text: string): Result {
    return {
        glyph: "public",
        title: `Search the web for “${text}”`,
        subtitle: "DuckDuckGo",
        action: "Search",
        activate: () => launch(`xdg-open ${q("https://duckduckgo.com/?q=" + encodeURIComponent(text))}`),
    }
}

export function search(text: string): Search {
    if (text.startsWith(">")) return { sync: commandResults(text.slice(1).trim()) }
    if (text.startsWith("=")) return { sync: [], pending: () => calcResults(text.slice(1)), pendingFirst: true }
    if (text.startsWith(";")) return { sync: [], pending: () => clipboardResults(text.slice(1)) }

    const t = text.trim()
    if (!t) return { sync: [] }
    return {
        sync: [...windowResults(t), ...appResults(t), webResult(t)],
        pending: looksLikeMath(t) ? () => calcResults(t) : undefined,
        pendingFirst: true,
    }
}
