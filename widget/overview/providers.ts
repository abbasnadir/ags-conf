import GLib from "gi://GLib"
import AstalApps from "gi://AstalApps"
import { appIcon, desktopIcon } from "../../shared/lib/app-icons"
import { appBinary, getApps, launchApp } from "../../shared/lib/apps"
import { dsp, hstate } from "../../shared/lib/hyprland"
import { runTool } from "../../shared/lib/tools"
import { launch, sh, which } from "../../shared/lib/util"
import { settings } from "../../shared/settings/options"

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

interface Search {
    sync: Result[]
    /** slower results (qalc, cliphist), placed before or after the sync ones */
    pending?: () => Promise<Result[]>
    pendingFirst?: boolean
}

let clipCache: Promise<string[]> | null = null
let commandCache: Promise<string[]> | null = null

/** Called when the overview opens so new commands / clipboard entries show up. */
export function refreshProviders() {
    clipCache = null
    commandCache = null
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
            activate: () => runTool("terminal", { cmd: `${cmd}; read` }),
        },
    ]
}

/** Installed commands starting with what was typed. */
async function commandCompletions(cmd: string): Promise<Result[]> {
    if (/\s/.test(cmd)) return []
    commandCache ??= sh(["bash", "-c", "compgen -c | grep -E '^[a-zA-Z0-9]' | sort -u"]).then((out) =>
        out.split("\n").filter((c) => which(c)),
    )
    return (await commandCache)
        .filter((c) => c.startsWith(cmd) && c !== cmd)
        .sort((a, b) => a.length - b.length || a.localeCompare(b))
        .slice(0, 40)
        .map((c) => ({
            glyph: "terminal",
            title: c,
            subtitle: GLib.find_program_in_path(c) ?? undefined,
            action: "Open in terminal",
            activate: () => runTool("terminal", { cmd: `${c}; read` }),
        }))
}

const isCommand = (text: string) => {
    const bin = text.split(/\s+/)[0]
    return /^[\w./~+-]+$/.test(bin) && which(bin)
}

const ARITH = /^[\s\d.,+\-*/^%()!]+$/
const UNITS = /^\s*[-+]?\d[\d.,]*\s*[a-zµ°$€£%]+.*\s(to|in|->)\s+\S+/i
const FUNCS = /^\s*(sqrt|cbrt|sin|cos|tan|asin|acos|atan|log|ln|exp|abs|factorial)\s*\(/i

function looksLikeMath(text: string) {
    const t = text.trim()
    if (!t || !/\d/.test(t)) return FUNCS.test(t)
    if (ARITH.test(t)) return /\d\s*[+\-*/^%!]|[)(]/.test(t)
    return UNITS.test(t) || FUNCS.test(t)
}

async function calcResults(expr: string): Promise<Result[]> {
    const e = expr.trim()
    if (!e) return []
    const out = (await runTool("calculator", { expr: e })).trim().split("\n").pop()?.trim() ?? ""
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

const appResult = (app: AstalApps.Application): Result => ({
    icon: desktopIcon(app),
    title: app.name,
    subtitle: app.description || undefined,
    action: "Launch",
    activate: () => launchApp(app),
})

/** Every installed app, most used first. */
export function allApps(): Result[] {
    return getApps()
        .get_list()
        .sort((a, b) => b.frequency - a.frequency || a.name.localeCompare(b.name))
        .map(appResult)
}

function webResult(text: string): Result {
    const url = settings.launcher.searchUrl.peek().replace("{query}", encodeURIComponent(text))
    return {
        glyph: "public",
        title: `Search the web for “${text}”`,
        subtitle: url.match(/^https?:\/\/(?:www\.)?([^/]+)/)?.[1],
        action: "Search",
        activate: () => runTool("links", { url }),
    }
}

export function search(text: string): Search {
    if (text.startsWith(">")) {
        const cmd = text.slice(1).trim()
        return { sync: commandResults(cmd), pending: () => commandCompletions(cmd) }
    }
    if (text.startsWith("=")) return { sync: [], pending: () => calcResults(text.slice(1)), pendingFirst: true }
    if (text.startsWith(";")) return { sync: [], pending: () => clipboardResults(text.slice(1)) }

    const t = text.trim()
    if (!t) return { sync: [] }
    const apps = getApps().fuzzy_query(t)
    const lower = t.toLowerCase()
    const appMatches = apps.some(
        (a) => a.name.toLowerCase().startsWith(lower) || appBinary(a).toLowerCase() === lower,
    )
    const command = isCommand(t) ? commandResults(t) : []
    const found = apps.slice(0, 30).map(appResult)
    return {
        // A command nobody has an app for (e.g. "htop", "git status") goes first.
        sync: [
            ...(appMatches ? [] : command),
            ...windowResults(t),
            ...found,
            ...(appMatches ? command : []),
            webResult(t),
        ],
        pending: looksLikeMath(t) ? () => calcResults(t) : undefined,
        pendingFirst: true,
    }
}
