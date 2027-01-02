// What your own styles use from the web: pictures, fonts and other styles. Nothing is loaded before you say yes to its
// address. Then it stays on this PC, so the shell doesn't need the web for it anymore and it can't change by itself.
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import Soup from "gi://Soup?version=3.0"
import { createState } from "gnim"
import { isPicture } from "../pictures/image"
import { exists, privateDir, STATE_DIR } from "../util"

export type WebKind = "picture" | "font" | "style"
export type WebFile = { address: string; kind: WebKind }

const DIR = `${STATE_DIR}/css-web`
const MAX_MB: Record<WebKind, number> = { picture: 30, font: 30, style: 5 }

const [changes, setChanges] = createState(0)
/** Changes when a file was downloaded or deleted */
export { changes as webFileChanges }

const [failed, setFailed] = createState<Record<string, string>>({})
/** Why something couldn't be downloaded, by address */
export { failed as webFileProblems }

const [moved, setMoved] = createState<Record<string, string>>({})
/** Where another website has something now. That one needs your OK too. */
export { moved as movedTo }

const sum = (text: string) => GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, text, -1)!
const withoutPart = (address: string) => address.replace(/#.*$/s, "")

export function webFilePath(address: string) {
    const [, ending = ""] = withoutPart(address).match(/^[^?]*\/[^/?]*(\.[a-z\d]{1,5})(?:\?|$)/i) ?? []
    return `${DIR}/${sum(withoutPart(address))}${ending.toLowerCase()}`
}

export function webFileSize(address: string): number | null {
    try {
        return Gio.File.new_for_path(webFilePath(address)).query_info("standard::size", 0, null).get_size()
    } catch {
        return null
    }
}

/** Whether it needs your OK, for the first time or because it's somewhere else now */
export const isMissing = (address: string) => !exists(webFilePath(address)) || address in moved.peek()

export const siteOf = (address: string) => address.match(/^https?:\/\/(?:[^/?#]*@)?([^/?#]+)/i)?.[1].toLowerCase() ?? address

let session: Soup.Session | null = null

const NEXT = [301, 302, 303, 307, 308]

/** The whole content, or the address of another website that has it. */
async function load(address: string, limit: number): Promise<Uint8Array | string> {
    session ??= new Soup.Session({ timeout: 20, userAgent: "ags-shell" })
    let next = address
    for (let hops = 0; hops < 8; hops++) {
        const message = Soup.Message.new("GET", next)
        if (!message) throw new Error("this isn't a web address")
        message.set_flags(Soup.MessageFlags.NO_REDIRECT)
        const stream = await new Promise<Gio.InputStream>((resolve, reject) =>
            session!.send_async(message, GLib.PRIORITY_LOW, null, (s, res) => {
                try {
                    resolve(s!.send_finish(res))
                } catch (e) {
                    reject(e)
                }
            }),
        )
        try {
            const status = message.status_code
            const target = NEXT.includes(status) ? message.get_response_headers().get_one("Location") : null
            if (target) {
                const there = GLib.Uri.resolve_relative(next, target, GLib.UriFlags.PARSE_RELAXED | GLib.UriFlags.ENCODED)
                const isSame = siteOf(there) === siteOf(next) && (/^https:/i.test(there) || /^http:/i.test(next))
                if (!isSame) return there
                next = there
                continue
            }
            if (status !== 200) throw new Error(status === 404 ? "it isn't there" : `the website answered with ${status}`)
            return await readAll(stream, limit)
        } finally {
            stream.close_async(GLib.PRIORITY_LOW, null, null)
        }
    }
    throw new Error("the website sends it around in circles")
}

function readAll(stream: Gio.InputStream, limit: number): Promise<Uint8Array> {
    const parts: Uint8Array[] = []
    let size = 0
    return new Promise((resolve, reject) => {
        const read = () =>
            stream.read_bytes_async(256 * 1024, GLib.PRIORITY_LOW, null, (_, res) => {
                try {
                    const part = stream.read_bytes_finish(res).toArray()
                    size += part.length
                    if (size > limit) throw new Error(`it is bigger than ${limit / 1024 / 1024} MB`)
                    if (part.length) {
                        parts.push(part)
                        return read()
                    }
                    const all = new Uint8Array(size)
                    let at = 0
                    for (const p of parts) {
                        all.set(p, at)
                        at += p.length
                    }
                    resolve(all)
                } catch (e) {
                    reject(e)
                }
            })
        read()
    })
}

const FONT_STARTS = ["\0\x01\0\0", "OTTO", "true", "ttcf", "wOFF", "wOF2"]

/** Websites answer with a page when something is wrong. */
function checkContent(kind: WebKind, bytes: Uint8Array) {
    if (!bytes.length) throw new Error("it is empty")
    if (kind === "font" && !FONT_STARTS.includes(String.fromCharCode(...bytes.subarray(0, 4)))) throw new Error("it isn't a font")
    if (kind === "style" && /^\s*<(!doctype|html)/i.test(new TextDecoder().decode(bytes.subarray(0, 200)))) throw new Error("it is a page and not a style")
}

/** Names of files that are on their way */
const loading = new Set<string>()

/** Only call this for an address that you said yes to. */
async function download({ address, kind }: WebFile) {
    const path = webFilePath(address)
    const part = `${path}.part`
    loading.add(GLib.path_get_basename(part))
    const { [address]: _, ...others } = failed.peek()
    setFailed(others)
    try {
        const answer = await load(moved.peek()[address] ?? withoutPart(address), MAX_MB[kind] * 1024 * 1024)
        if (typeof answer === "string") {
            if (!/^https?:/i.test(answer)) throw new Error("the website sends you to something that isn't on the web")
            setMoved({ ...moved.peek(), [address]: answer })
            return
        }
        checkContent(kind, answer)
        privateDir(STATE_DIR)
        privateDir(DIR)
        Gio.File.new_for_path(part).replace_contents(answer, null, false, Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null)
        if (kind === "picture" && !isPicture(part)) throw new Error("it isn't a picture, or too big for one")
        GLib.rename(part, path)
        const { [address]: _, ...others } = moved.peek()
        setMoved(others)
    } catch (e) {
        GLib.unlink(part)
        setFailed({ ...failed.peek(), [address]: e instanceof GLib.Error || e instanceof Error ? e.message : String(e) })
    } finally {
        loading.delete(GLib.path_get_basename(part))
    }
}

export async function downloadAll(files: WebFile[], onStep: (done: number) => void = () => {}) {
    let done = 0
    for (const file of files) {
        onStep(done++)
        await download(file)
    }
    setChanges(changes.peek() + 1)
}

export function deleteWebFile(address: string) {
    GLib.unlink(webFilePath(address))
    setChanges(changes.peek() + 1)
}

/** What was downloaded, but isn't one of these addresses, and its size. Only the file names are known, not where it was from. */
export function otherWebFiles(used: string[]) {
    const names: string[] = []
    let size = 0
    if (!exists(DIR)) return { names, size }
    const keep = new Set(used.map((address) => GLib.path_get_basename(webFilePath(address))))
    const all = Gio.File.new_for_path(DIR).enumerate_children("standard::name,standard::size", Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null)
    for (let info = all.next_file(null); info; info = all.next_file(null)) {
        if (keep.has(info.get_name()) || loading.has(info.get_name())) continue
        names.push(info.get_name())
        size += info.get_size()
    }
    return { names: names.sort(), size }
}

export function deleteOtherWebFiles(used: string[]) {
    const { names } = otherWebFiles(used)
    for (const name of names) GLib.unlink(`${DIR}/${name}`)
    if (names.length) setChanges(changes.peek() + 1)
}
