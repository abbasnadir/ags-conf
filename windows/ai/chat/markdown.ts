// Turns Markdown into Pango markup, the format GTK labels understand.
import Pango from "gi://Pango"
import { visible } from "../../../shared/lib/questions"
import { isWebLink } from "../../../shared/lib/util"

/** Matches $font-mono in styles/shared/_lib.scss */
const MONO_FAMILY = "JetBrainsMono Nerd Font, JetBrains Mono, monospace"

type Block =
    | { type: "text"; markup: string }
    | {
          type: "code"
          lang: string
          code: string
          /** fence not closed yet (still streaming) */
          open: boolean
      }

interface RenderOptions {
    /** hex color used (at low alpha) behind inline code, usually the label's foreground */
    codeBg?: string
}

function escapeMarkup(text: string) {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
}

/** Finding the marks in a longer line takes seconds, and a paragraph never is that long. */
const MAX_LINE = 5000
/** Columns of a table are filled up with spaces. */
const MAX_TABLE = 2000

/** Pango doesn't know GtkLabel's <a> tag, so swap it for <span> before checking. */
function isValidMarkup(markup: string) {
    const pango = markup.replace(/<a\s[^>]*>/g, "<span>").replace(/<\/a>/g, "</span>")
    try {
        Pango.parse_markup(pango, -1, "")
        return true
    } catch {
        return false
    }
}

// ---------------------------------------------------------------- block splitting

type Segment = { type: "text"; text: string } | { type: "code"; lang: string; code: string; open: boolean }

const FENCE_OPEN = /^([ \t]*)(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/

function splitFences(src: string): Segment[] {
    const lines = src.replace(/\r\n?/g, "\n").split("\n")
    const out: Segment[] = []
    let text: string[] = []

    const flushText = () => {
        if (text.length) out.push({ type: "text", text: text.join("\n") })
        text = []
    }

    for (let i = 0; i < lines.length; i++) {
        const m = lines[i].length < MAX_LINE && lines[i].match(FENCE_OPEN)
        if (!m) {
            text.push(lines[i])
            continue
        }
        flushText()
        const indent = m[1].length
        const char = m[2][0]
        const len = m[2].length
        const lang = (m[3] ?? "").slice(0, 40)
        const close = new RegExp(`^[ \\t]*\\${char}{${len},}\\s*$`)
        const code: string[] = []
        let closed = false
        for (i++; i < lines.length; i++) {
            if (close.test(lines[i])) {
                closed = true
                break
            }
            code.push(indent ? lines[i].replace(new RegExp(`^ {0,${indent}}`), "") : lines[i])
        }
        out.push({ type: "code", lang, code: code.join("\n"), open: !closed })
    }
    flushText()
    return out
}

// ---------------------------------------------------------------- inline

const PH = /\uE000(\d+)\uE001/g

function emphasis(escaped: string) {
    return escaped
        .replace(/\*\*\*(?=\S)(.+?)(?<=\S)\*\*\*/g, "<b><i>$1</i></b>")
        .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, "<b>$1</b>")
        .replace(/(?<![\p{L}\p{N}_])__(?=\S)(.+?)(?<=\S)__(?![\p{L}\p{N}_])/gu, "<b>$1</b>")
        .replace(/(?<![*\p{L}\p{N}\\])\*(?=[^\s*])(.+?)(?<=[^\s*\\])\*(?![*\p{L}\p{N}])/gu, "<i>$1</i>")
        .replace(/(?<![\p{L}\p{N}_\\])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\p{L}\p{N}_])/gu, "<i>$1</i>")
        .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, "<s>$1</s>")
        .replace(/\\([\\`*_{}\[\]()#+\-.!~|>])/g, "$1")
}

function inline(text: string, opts: RenderOptions = {}): string {
    const slots: string[] = []
    const stash = (markup: string) => `\uE000${slots.push(markup) - 1}\uE001`
    const bg = opts.codeBg ? ` background="${opts.codeBg}" bgalpha="16%"` : ""
    // The title shows where a link really goes. GTK reads it as markup once more.
    const link = (url: string, label: string) =>
        stash(isWebLink(url) ? `<a href="${escapeMarkup(url)}" title="${escapeMarkup(escapeMarkup(visible(url)))}">${label}</a>` : label)

    // Its own marks would put a piece into itself, over and over.
    let s = text
        .replace(/[\uE000\uE001]/g, "")
        .replace(/(`+)(?!`)(.+?)(?<!`)\1(?!`)/g, (_, _t, code: string) =>
            stash(`<span font_family="${MONO_FAMILY}"${bg}>\u2009${escapeMarkup(code.trim() || code)}\u2009</span>`),
        )
        .replace(/!\[([^\]]*)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g, (_, alt: string, url: string) =>
            link(url, `🖼 ${escapeMarkup(alt || url)}`),
        )
        .replace(/\[([^\]]+)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g, (_, label: string, url: string) =>
            link(url, emphasis(escapeMarkup(label))),
        )
        .replace(/<((?:https?|mailto):[^>\s]+)>/g, (_, url: string) => link(url, escapeMarkup(url)))
        .replace(/\bhttps?:\/\/[^\s<>\uE000\uE001]*[^\s<>\uE000\uE001.,;:!?)\]'"*_]/g, (url) =>
            link(url, escapeMarkup(url)),
        )

    s = emphasis(escapeMarkup(s))
    for (let n = 0; n < 4 && PH.test(s); n++) {
        PH.lastIndex = 0
        s = s.replace(PH, (_, i: string) => slots[Number(i)] ?? "")
    }
    PH.lastIndex = 0
    return s
}

/** Plain-text width approximation of a table cell, ignoring Markdown markers. */
function visibleLength(cell: string) {
    return [
        ...cell
            .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
            .replace(/\*\*|__|~~|`/g, "")
            .replace(/(?<!\w)[*_](?=\S)|(?<=\S)[*_](?!\w)/g, ""),
    ].length
}

function splitRow(line: string) {
    return line
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split(/(?<!\\)\|/)
        .map((c) => c.trim())
}

const TABLE_SEP = /^(?=.*\|)\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

function renderTable(rows: string[][], opts: RenderOptions) {
    const cols = Math.max(...rows.map((r) => r.length))
    const widths = Array.from({ length: cols }, (_, c) => Math.max(1, ...rows.map((r) => visibleLength(r[c] ?? ""))))
    if (widths.reduce((sum, w) => sum + w, 0) > MAX_TABLE) return ""
    const fmt = (row: string[], header: boolean) =>
        widths
            .map((w, c) => {
                const cell = row[c] ?? ""
                const m = inline(cell, opts)
                const pad = " ".repeat(Math.max(0, w - visibleLength(cell)))
                return (header ? `<b>${m}</b>` : m) + pad
            })
            .join(" │ ")
    const sep = `<span fgalpha="45%">${widths.map((w) => "─".repeat(w)).join("─┼─")}</span>`
    const lines = [fmt(rows[0], true), sep, ...rows.slice(1).map((r) => fmt(r, false))]
    return `<span font_family="${MONO_FAMILY}">${lines.join("\n")}</span>`
}

const BULLETS = ["•", "◦", "▪"]

function renderLine(line: string, opts: RenderOptions): string {
    let m: RegExpMatchArray | null

    if ((m = line.match(/^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/))) {
        const body = inline(m[2], opts)
        switch (m[1].length) {
            case 1:
                return `<span size="x-large" weight="bold">${body}</span>`
            case 2:
                return `<span size="large" weight="bold">${body}</span>`
            default:
                return `<b>${body}</b>`
        }
    }
    if (/^ {0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
        return `<span fgalpha="40%">${"─".repeat(24)}</span>`
    }
    if ((m = line.match(/^\s*>\s?(.*)$/))) {
        let body = m[1]
        let depth = 1
        while (/^>\s?/.test(body)) {
            body = body.replace(/^>\s?/, "")
            depth++
        }
        return `<span fgalpha="45%">${"▎".repeat(depth)}</span> <span fgalpha="80%"><i>${inline(body, opts)}</i></span>`
    }
    if ((m = line.match(/^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/))) {
        const level = Math.floor(m[1].length / 2)
        const box = m[2] === " " ? "☐" : "☑"
        return `${"    ".repeat(level)}  ${box}  ${inline(m[3], opts)}`
    }
    if ((m = line.match(/^(\s*)[-*+]\s+(.*)$/))) {
        const level = Math.floor(m[1].length / 2)
        return `${"    ".repeat(level)}  ${BULLETS[level % BULLETS.length]}  ${inline(m[2], opts)}`
    }
    if ((m = line.match(/^(\s*)(\d{1,9})([.)])\s+(.*)$/))) {
        const level = Math.floor(m[1].length / 2)
        return `${"    ".repeat(level)}  ${m[2]}.  ${inline(m[4], opts)}`
    }
    return inline(line, opts)
}

function safe(markup: string, raw: string) {
    return isValidMarkup(markup) ? markup : escapeMarkup(raw)
}

/** Converts a Markdown text section (no fenced code) to Pango markup. */
function textToMarkup(text: string, opts: RenderOptions = {}): string {
    const lines = text.split("\n")
    const out: string[] = []
    let blank = 0

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i]

        if (line.trim() === "") {
            blank++
            continue
        }
        if (out.length && blank) out.push("")
        blank = 0

        if (line.length > MAX_LINE) {
            out.push(escapeMarkup(line))
            continue
        }
        if (line.includes("|") && i + 1 < lines.length && lines[i + 1].length < MAX_LINE && TABLE_SEP.test(lines[i + 1])) {
            const raw = [line]
            const rows = [splitRow(line)]
            let j = i + 2
            raw.push(lines[i + 1])
            while (j < lines.length && lines[j].length < MAX_LINE && lines[j].includes("|") && lines[j].trim() !== "") {
                raw.push(lines[j])
                rows.push(splitRow(lines[j]))
                j++
            }
            const table = renderTable(rows, opts)
            out.push(table ? safe(table, raw.join("\n")) : escapeMarkup(raw.join("\n")))
            i = j - 1
            continue
        }

        out.push(safe(renderLine(line, opts), line))
    }
    return out.join("\n")
}

/** GTK takes ten seconds for a label with 15 000 lines, and a model that doesn't stop can write that many. */
function pieces(text: string, max: number) {
    const lines = text.split("\n")
    return Array.from({ length: Math.ceil(lines.length / max) }, (_, i) => lines.slice(i * max, (i + 1) * max).join("\n"))
}

/** `made` keeps the paragraphs from one call to the next, because only the last one changes while an answer comes in. */
export function renderMarkdown(src: string, opts: RenderOptions = {}, made = new Map<string, string>()): Block[] {
    const blocks: Block[] = []
    const before = new Map(made)
    made.clear()
    for (const seg of splitFences(src)) {
        if (seg.type === "code") {
            for (const code of pieces(seg.code, 2000)) blocks.push({ ...seg, code })
        } else {
            // One block per paragraph: while streaming only the last label is laid out again.
            for (const part of seg.text.split(/\n[ \t]*\n/).flatMap((p) => pieces(p, 500))) {
                const at = `${opts.codeBg} ${part}`
                const markup = made.get(at) ?? before.get(at) ?? textToMarkup(part, opts)
                made.set(at, markup)
                if (markup.trim() !== "") blocks.push({ type: "text", markup })
            }
        }
    }
    return blocks
}

export function rgbaToHex(r: number, g: number, b: number) {
    const h = (v: number) =>
        Math.round(Math.min(1, Math.max(0, v)) * 255)
            .toString(16)
            .padStart(2, "0")
    return `#${h(r)}${h(g)}${h(b)}`
}
